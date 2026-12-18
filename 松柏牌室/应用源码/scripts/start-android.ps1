[CmdletBinding()]
param([string]$SdkRoot = (Join-Path $env:LOCALAPPDATA 'PokerAndroidSDK'), [string]$Serial = 'emulator-5560', [switch]$Headless, [switch]$UseExpo)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $projectRoot
$adb=Join-Path $SdkRoot 'platform-tools\adb.exe'
if(!(Test-Path -LiteralPath $adb)){throw "Android SDK not found at $SdkRoot"}
$env:ANDROID_HOME=$SdkRoot
$env:ANDROID_SDK_ROOT=$SdkRoot
$env:ANDROID_AVD_HOME=Join-Path $SdkRoot 'avd'
$env:EXPO_OFFLINE='1'
$env:REACT_NATIVE_PACKAGER_HOSTNAME='127.0.0.1'
$log=Join-Path $projectRoot '.local'
[void][IO.Directory]::CreateDirectory($log)
function PortOpen([int]$Port){
  $c=[Net.Sockets.TcpClient]::new()
  try{$c.Connect('127.0.0.1',$Port);return $true}catch{return $false}finally{$c.Dispose()}
}
function AwaitPort([int]$Port){for($i=0;$i -lt 90;$i++){if(PortOpen $Port){return};Start-Sleep -Seconds 1};throw "Timeout on port $Port. See .local logs."}
$apk=Join-Path $projectRoot 'verification\PineTable-practice.apk'
$nativeReady=(!$UseExpo -and (Test-Path -LiteralPath $apk))
if(!$nativeReady -and !(Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\expo'))){
  & npm.cmd ci
  if($LASTEXITCODE -ne 0){throw 'Client installation failed'}
}
if($nativeReady -and !(Test-Path -LiteralPath (Join-Path $projectRoot 'server\node_modules\ws')) -and !(Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules\ws'))){
  & npm.cmd ci --prefix server --ignore-scripts --no-audit --no-fund
  if($LASTEXITCODE -ne 0){throw 'Server installation failed'}
}
if(!(PortOpen 4731)){
  Start-Process -FilePath (Get-Command node).Source -ArgumentList 'server/index.mjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $log 'launch-server.log') -RedirectStandardError (Join-Path $log 'launch-server-error.log')
  AwaitPort 4731
}
if(!$nativeReady -and !(Test-Path -LiteralPath (Join-Path $projectRoot '.env.local'))){throw 'The port is occupied by a server from another directory. Start the matching server before launching.'}
$avds=& $adb devices
if(!($avds -match "^$([regex]::Escape($Serial))\s+device")){
  if($Serial -ne 'emulator-5560'){throw "Connect $Serial first."}
  $opts=@('-avd','Poker_API35','-no-audio','-no-snapshot','-gpu','software','-port','5560')
  if($Headless){$opts+='-no-window'}
  $emulator=Join-Path $SdkRoot 'emulator\emulator.exe'
  $window=if($Headless){'Hidden'}else{'Normal'}
  Start-Process $emulator -ArgumentList $opts -WindowStyle $window -RedirectStandardOutput (Join-Path $log 'emulator.log') -RedirectStandardError (Join-Path $log 'emulator-error.log')
}
$booted=$false
for($i=0;$i -lt 150;$i++){$boot=& $adb -s $Serial shell getprop sys.boot_completed 2>$null;if($boot -match '^1$'){$booted=$true;break};Start-Sleep -Seconds 2}
if(!$booted){throw 'Emulator did not boot'}
& $adb -s $Serial reverse tcp:4731 tcp:4731
$apk=Join-Path $projectRoot 'verification\PineTable-practice.apk'
if(!$UseExpo -and (Test-Path -LiteralPath $apk)){
  & $adb -s $Serial install -r $apk;if($LASTEXITCODE -ne 0){throw 'Practice APK installation failed'}
  & $adb -s $Serial shell am start -n studio.pinetable.practice/.MainActivity
}else{
  if(!(PortOpen 8081)){Start-Process -FilePath (Get-Command node).Source -ArgumentList 'node_modules/expo/bin/cli','start','--localhost','--port','8081' -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $log 'launch-metro.log') -RedirectStandardError (Join-Path $log 'launch-metro-error.log');AwaitPort 8081}
  if(!(& $adb -s $Serial shell pm path host.exp.exponent)){
    $go=Join-Path $SdkRoot 'downloads\ExpoGo-verifiedsize.apk'
    if(!(Test-Path -LiteralPath $go)){throw 'Install Expo Go SDK 58 on this emulator.'}
    & $adb -s $Serial install -r $go;if($LASTEXITCODE -ne 0){throw 'Expo Go installation failed'}
  }
  & $adb -s $Serial reverse tcp:8081 tcp:8081
  & $adb -s $Serial shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 host.exp.exponent
}
