import { useEffect, useState, type CSSProperties } from 'react'
import Taro from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { flightPath, type Flight } from '../../payout'
import './victory.css'

export function Victory() {
  return (
    <View className="victory">
      <View className="wings">
        <View className="feather" />
        <View className="feather mirror" />
        <Text className="gold-label">胜利</Text>
      </View>
    </View>
  )
}

// Mount once per settled hand. Opening the review or revealing extra cards
// later must not restart the transfer.
export function Payout({ winners }: { winners: Map<number, number> }) {
  const [flights, setFlights] = useState<Flight[]>([])
  useEffect(() => {
    let live = true
    Taro.nextTick(() => {
      if (!live) return
      const query = Taro.createSelectorQuery()
      query.select('.field').boundingClientRect()
      query.select('.pot .chip').boundingClientRect()
      query.select('.board').boundingClientRect()
      winners.forEach((_, seat) => {
        query.select('#ring-' + seat).boundingClientRect()
      })
      query.exec(([field, chip, board, ...rings]) => {
        if (!live || !field || !chip || !board) return
        setFlights(
          rings
            .filter(Boolean)
            .map((ring: Taro.NodesRef.BoundingClientRectCallbackResult) =>
              flightPath(field, chip, board, ring),
            ),
        )
      })
    })
    return () => {
      live = false
    }
  }, [])
  return (
    <View className="payout-layer">
      {flights.map((path, i) => (
        <View className="payout-origin" key={i} style={path as CSSProperties}>
          {[0, 1, 2].map((n) => (
            <View
              key={n}
              className="chip payout-chip"
              style={{ animationDelay: 230 + n * 92 + 'ms' }}
            />
          ))}
        </View>
      ))}
    </View>
  )
}
