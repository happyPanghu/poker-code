export default defineAppConfig({
  ...(process.env.TRAINER_LOCATION === '1'
    ? {
        permission: {
          'scope.userFuzzyLocation': {
            desc: '报名周榜时识别所在省份，可手动选择',
          },
        },
        requiredPrivateInfos: ['getFuzzyLocation'],
      }
    : {}),
  pages: ['pages/index/index'],
  window: {
    navigationStyle: 'custom',
    navigationBarTextStyle: 'black',
    navigationBarTitleText: 'AI 对战',
    backgroundColor: '#eef2f9',
  },
})
