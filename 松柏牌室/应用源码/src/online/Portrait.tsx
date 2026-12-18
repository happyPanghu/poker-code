import React from "react";
import { Image, Platform, StyleSheet, View } from "react-native";

export const portraits = [
  require("../../assets/portraits/0.jpg"),
  require("../../assets/portraits/1.jpg"),
  require("../../assets/portraits/2.jpg"),
  require("../../assets/portraits/3.jpg"),
  require("../../assets/portraits/4.jpg"),
  require("../../assets/portraits/5.jpg"),
  require("../../assets/portraits/6.jpg"),
  require("../../assets/portraits/7.jpg"),
  require("../../assets/portraits/8.jpg"),
  require("../../assets/portraits/9.jpg"),
  require("../../assets/portraits/10.jpg"),
  require("../../assets/portraits/11.jpg"),
  require("../../assets/portraits/12.jpg"),
  require("../../assets/portraits/13.jpg"),
  require("../../assets/portraits/14.jpg"),
  require("../../assets/portraits/15.jpg"),
  require("../../assets/portraits/16.jpg"),
  require("../../assets/portraits/17.jpg"),
  require("../../assets/portraits/18.jpg"),
  require("../../assets/portraits/19.jpg"),
  require("../../assets/portraits/20.jpg"),
  require("../../assets/portraits/21.jpg"),
  require("../../assets/portraits/22.jpg"),
  require("../../assets/portraits/23.jpg"),
  require("../../assets/portraits/24.jpg"),
  require("../../assets/portraits/25.jpg"),
  require("../../assets/portraits/26.jpg"),
  require("../../assets/portraits/27.jpg"),
  require("../../assets/portraits/28.jpg"),
  require("../../assets/portraits/29.jpg"),
  require("../../assets/portraits/30.jpg"),
  require("../../assets/portraits/31.jpg"),
  require("../../assets/portraits/32.jpg"),
  require("../../assets/portraits/33.jpg"),
  require("../../assets/portraits/34.jpg"),
  require("../../assets/portraits/35.jpg"),
  require("../../assets/portraits/36.jpg"),
  require("../../assets/portraits/37.jpg"),
  require("../../assets/portraits/38.jpg"),
  require("../../assets/portraits/39.jpg"),
  require("../../assets/portraits/40.jpg"),
  require("../../assets/portraits/41.jpg"),
  require("../../assets/portraits/42.jpg"),
  require("../../assets/portraits/43.jpg"),
  require("../../assets/portraits/44.jpg"),
  require("../../assets/portraits/45.jpg"),
  require("../../assets/portraits/46.jpg"),
  require("../../assets/portraits/47.jpg"),
  require("../../assets/portraits/48.jpg"),
  require("../../assets/portraits/49.jpg"),
  require("../../assets/portraits/50.jpg"),
  require("../../assets/portraits/51.jpg"),
  require("../../assets/portraits/52.jpg"),
  require("../../assets/portraits/53.jpg"),
  require("../../assets/portraits/54.jpg"),
  require("../../assets/portraits/55.jpg"),
  require("../../assets/portraits/56.jpg"),
  require("../../assets/portraits/57.jpg"),
  require("../../assets/portraits/58.jpg"),
  require("../../assets/portraits/59.jpg"),
  require("../../assets/portraits/60.jpg"),
  require("../../assets/portraits/61.jpg"),
  require("../../assets/portraits/62.jpg"),
  require("../../assets/portraits/63.jpg"),
  require("../../assets/portraits/64.jpg"),
  require("../../assets/portraits/65.jpg"),
  require("../../assets/portraits/66.jpg"),
  require("../../assets/portraits/67.jpg"),
  require("../../assets/portraits/68.jpg"),
  require("../../assets/portraits/69.jpg"),
  require("../../assets/portraits/70.jpg"),
  require("../../assets/portraits/71.jpg"),
  require("../../assets/portraits/72.jpg"),
  require("../../assets/portraits/73.jpg"),
  require("../../assets/portraits/74.jpg"),
  require("../../assets/portraits/75.jpg"),
  require("../../assets/portraits/76.jpg"),
  require("../../assets/portraits/77.jpg"),
  require("../../assets/portraits/78.jpg"),
  require("../../assets/portraits/79.jpg"),
  require("../../assets/portraits/80.jpg"),
  require("../../assets/portraits/81.jpg"),
  require("../../assets/portraits/82.jpg"),
  require("../../assets/portraits/83.jpg"),
  require("../../assets/portraits/84.jpg"),
  require("../../assets/portraits/85.jpg"),
  require("../../assets/portraits/86.jpg"),
  require("../../assets/portraits/87.jpg"),
  require("../../assets/portraits/88.jpg"),
  require("../../assets/portraits/89.jpg"),
  require("../../assets/portraits/90.jpg"),
  require("../../assets/portraits/91.jpg"),
  require("../../assets/portraits/92.jpg"),
  require("../../assets/portraits/93.jpg"),
  require("../../assets/portraits/94.jpg"),
  require("../../assets/portraits/95.jpg"),
  require("../../assets/portraits/96.jpg"),
  require("../../assets/portraits/97.jpg"),
  require("../../assets/portraits/98.jpg"),
  require("../../assets/portraits/99.jpg"),
  require("../../assets/portraits/100.jpg"),
  require("../../assets/portraits/101.jpg"),
  require("../../assets/portraits/102.jpg"),
  require("../../assets/portraits/103.jpg"),
  require("../../assets/portraits/104.jpg"),
  require("../../assets/portraits/105.jpg"),
  require("../../assets/portraits/106.jpg"),
  require("../../assets/portraits/107.jpg"),
  require("../../assets/portraits/108.jpg"),
  require("../../assets/portraits/109.jpg"),
  require("../../assets/portraits/110.jpg"),
  require("../../assets/portraits/111.jpg"),
  require("../../assets/portraits/112.jpg"),
] as const;

const foldedPortraits = [
  require("../../assets/portraits/folded/0.jpg"),
  require("../../assets/portraits/folded/1.jpg"),
  require("../../assets/portraits/folded/2.jpg"),
  require("../../assets/portraits/folded/3.jpg"),
  require("../../assets/portraits/folded/4.jpg"),
  require("../../assets/portraits/folded/5.jpg"),
  require("../../assets/portraits/folded/6.jpg"),
  require("../../assets/portraits/folded/7.jpg"),
  require("../../assets/portraits/folded/8.jpg"),
] as const;

export const portraitNames: readonly string[] = [
  // 0..8 经典原版
  "赤狐", "雪鸮", "猛虎", "黑豹", "白狼", "金刚鹦鹉", "棕熊", "海龟", "金雕",
  // 9..24 西游与水豚
  "水豚噜噜", "孙悟空", "猪八戒", "沙悟净", "唐僧", "白龙马", "哪吒", "二郎神",
  "牛魔王", "铁扇公主", "红孩儿", "玉兔", "嫦娥", "财神爷", "关羽", "诸葛亮",
  // 25..52 3D 萌宠
  "大熊猫", "柴犬", "哈士奇", "大橘猫", "黑猫", "小兔兔", "小仓鼠", "小狐狸",
  "小老虎", "小狮子", "小棕熊", "北极熊", "小考拉", "小企鹅", "小浣熊", "小海狸",
  "小水獭", "小树懒", "小青蛙", "小粉猪", "齐天小猴", "小鸭子", "大白鹅", "小大象",
  "小河马", "小恐龙", "独角兽", "中国龙",
  // 53..76 童话与角色
  "圣诞老人", "圣诞奶奶", "超级英雄", "反派魔王", "大魔法师", "森林精灵", "吸血鬼", "女超人",
  "小仙女", "灯神", "小僵尸", "巨魔", "王子", "公主", "扑克小丑", "小天使",
  "影忍者", "宇航员", "福尔摩斯", "小厨神", "大法官", "画家", "摇滚歌手", "飞行员",
  // 77..96 搞怪与表情
  "墨镜酷哥", "笑哭了", "星星眼", "发大财", "西部牛仔", "调皮恶魔", "小恶霸", "AI机器人",
  "外星人", "小幽灵", "酷骷髅", "学霸眼镜", "单片侦探", "伪装大师", "派对狂欢", "鬼脸搞怪",
  "思考人生", "捂嘴偷笑", "吃瓜群众", "牌桌之王",
  // 97..112 职业、海洋与好运
  "警察叔叔", "消防英雄", "白衣天使", "科学家", "大鲨鱼", "小鲸鱼", "小海豚", "小章鱼",
  "猫头鹰", "小蜜蜂", "蓝蝴蝶", "破壳小鸡", "爱心眼", "扑克王牌", "冠军奖杯", "发财钱袋",
];

export type AvatarCategory = {
  key: string;
  label: string;
  ids: readonly number[];
};

const range = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, i) => start + i);

export const avatarCategories: readonly AvatarCategory[] = [
  { key: "xiyou", label: "西游与水豚", ids: range(9, 24) },
  { key: "pets", label: "3D 萌宠", ids: [...range(25, 52), ...range(101, 108)] },
  { key: "fantasy", label: "童话与角色", ids: [...range(53, 76), ...range(97, 100)] },
  { key: "emoji", label: "搞怪与好运", ids: [...range(77, 96), ...range(109, 112)] },
  { key: "classic", label: "经典动物", ids: range(0, 8) },
];

export function portraitIndex(id: string, chosen?: number) {
  if (chosen !== undefined && chosen >= 0 && chosen < portraits.length)
    return chosen;
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return hash % portraits.length;
}

export default function Portrait({
  id,
  choice,
  folded = false,
  size = 42,
}: {
  id: string;
  choice?: number;
  folded?: boolean;
  size?: number;
}) {
  const idx = portraitIndex(id, choice);
  const radius = size / 2;

  if (folded && idx < foldedPortraits.length) {
    return (
      <Image
        accessible={false}
        source={foldedPortraits[idx]}
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }

  if (folded) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          overflow: "hidden",
          backgroundColor: "#1a2438",
        }}
      >
        <Image
          accessible={false}
          source={portraits[idx]}
          style={[
            { width: size, height: size, borderRadius: radius, opacity: 0.56 },
            Platform.OS === "web"
              ? ({ filter: "grayscale(100%) brightness(0.72)" } as object)
              : null,
          ]}
        />
        {Platform.OS !== "web" && (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(18, 28, 46, 0.34)" },
            ]}
          />
        )}
      </View>
    );
  }

  return (
    <Image
      accessible={false}
      source={portraits[idx]}
      style={{ width: size, height: size, borderRadius: radius }}
    />
  );
}
