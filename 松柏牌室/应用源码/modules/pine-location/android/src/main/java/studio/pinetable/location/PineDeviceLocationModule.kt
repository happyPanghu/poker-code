package studio.pinetable.location

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.round

class PineDeviceLocationModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var cancel: (() -> Unit)? = null

  override fun definition() = ModuleDefinition {
    Name("PineDeviceLocation")
    AsyncFunction("coordinate") { promise: Promise ->
      main.post { locate(promise) }
      Unit
    }
    OnActivityEntersBackground { main.post { cancel?.invoke() } }
    OnDestroy { main.post { cancel?.invoke() } }
  }

  private fun locate(promise: Promise) {
    cancel?.invoke()
    val context = appContext.reactContext
    if (context == null) {
      promise.reject("LOCATION_UNAVAILABLE", "Device unavailable", null)
      return
    }
    val coarse = context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
    val fine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
    if (coarse != PackageManager.PERMISSION_GRANTED && fine != PackageManager.PERMISSION_GRANTED) {
      promise.reject("LOCATION_PERMISSION", "Location permission required", null)
      return
    }
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val providers = manager.getProviders(true).filter { it in listOf("gps","network","fused") }
    val recent = providers.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
      .filter { SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos in 0..120_000_000_000L }
      .maxByOrNull { it.elapsedRealtimeNanos }
    if (recent != null) {
      promise.resolve(approximate(recent))
      return
    }

    lateinit var listener: LocationListener
    lateinit var timeout: Runnable
    var finished = false
    fun finish(location: Location?) {
      if (finished) return
      finished = true
      cancel = null
      main.removeCallbacks(timeout)
      runCatching { manager.removeUpdates(listener) }
      if (location != null) promise.resolve(approximate(location))
      else promise.reject("LOCATION_UNAVAILABLE", "No foreground position available", null)
    }
    listener = object : LocationListener {
      override fun onLocationChanged(location: Location) = finish(location)
      override fun onProviderEnabled(provider: String) {}
      override fun onProviderDisabled(provider: String) {}
      @Deprecated("Kept for API 24") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
    }
    timeout = Runnable { finish(null) }
    cancel = { finish(null) }
    val subscribed = providers.map { provider ->
      runCatching { manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper()) }.isSuccess
    }.any { it }
    if (subscribed) main.postDelayed(timeout, 12_000L) else finish(null)
  }

  private fun approximate(location: Location) = mapOf(
    "latitude" to round(location.latitude * 10) / 10,
    "longitude" to round(location.longitude * 10) / 10
  )
}
