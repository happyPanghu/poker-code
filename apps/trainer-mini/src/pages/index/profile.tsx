import { useState } from 'react'
import Taro from '@tarojs/taro'
import { Button, Input, Text, View } from '@tarojs/components'
import { Avatar } from './shared'
import './profile.css'

export type Identity = { name: string; avatar?: string; wechatPhoto?: string }
export default function Profile({
  uid,
  profile,
  save,
  busy,
  message,
}: {
  uid: string
  profile: Identity
  save: (patch: Partial<Identity>) => void
  busy: boolean
  message: string
}) {
  const [draft, setDraft] = useState(profile.name)
  const selected =
    profile.avatar || profile.wechatPhoto || '/media/portraits/0.jpg'
  function choosePhoto(path?: string) {
    if (!path || busy) return
    try {
      const base = Taro.env.USER_DATA_PATH + '/avatar-' + uid + '-'
      const dest =
        base + (profile.wechatPhoto === base + 'a.jpg' ? 'b' : 'a') + '.jpg'
      Taro.getFileSystemManager().copyFileSync(path, dest)
      save({ wechatPhoto: dest, avatar: dest })
    } catch {
      Taro.showToast({ title: '头像保存失败，请重试', icon: 'none' })
    }
  }
  function rename(value: string) {
    const next = value.trim() || profile.name
    setDraft(next)
    if (next !== profile.name) save({ name: next })
  }
  return (
    <View className="profile">
      <View className="group identity">
        <Button
          className="photo-picker"
          openType="chooseAvatar"
          disabled={busy}
          onChooseAvatar={(e) => choosePhoto(e.detail.avatarUrl)}
        >
          <Avatar id={0} src={selected} />
          <View className="photo-edit">更换</View>
        </Button>
        <View className="grow">
          <View className="muted">昵称 · 点击修改</View>
          <Input
            className="nickname-input"
            type="nickname"
            maxlength={12}
            value={draft}
            disabled={busy}
            onInput={(e) => setDraft(e.detail.value)}
            onBlur={(e) => rename(e.detail.value)}
            onConfirm={(e) => rename(e.detail.value)}
            onNickNameReview={(e) => {
              if (e.detail.pass === false) {
                setDraft('我')
                save({ name: '我' })
                Taro.showToast({ title: '请重新填写昵称', icon: 'none' })
              }
            }}
          />
          <View className="muted">微信已登录 · {uid.slice(0, 8)}</View>
        </View>
      </View>
      <View className="heading">选择头像</View>
      <View className="group avatar-set">
        {profile.wechatPhoto ? (
          <View
            className="wechat-photo"
            onClick={() => save({ avatar: profile.wechatPhoto })}
          >
            <Avatar id={0} src={profile.wechatPhoto} />
            <Text>使用微信头像</Text>
            <Text className="grow" />
            {selected === profile.wechatPhoto ? '✓' : ''}
          </View>
        ) : (
          <Button
            className="wechat-photo"
            openType="chooseAvatar"
            disabled={busy}
            onChooseAvatar={(e) => choosePhoto(e.detail.avatarUrl)}
          >
            使用微信头像
          </Button>
        )}
        <View className="avatar-grid">
          {Array.from({ length: 23 }, (_, i) => {
            const src = '/media/portraits/' + i + '.jpg'
            return (
              <View
                key={i}
                className={
                  'avatar-pick ' + (selected === src ? 'picked-photo' : '')
                }
                hoverClass="down"
                onClick={() => save({ avatar: src })}
              >
                <Avatar id={0} src={src} />
              </View>
            )
          })}
        </View>
      </View>
      <View className="muted profile-note">
        {message || '头像和昵称按账号保存在本机。'}
      </View>
    </View>
  )
}
