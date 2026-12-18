import React, { useState } from "react";
import { Button, Panel, Field, Copy, Row } from "./ui";
import { setEndpoint, storage } from "./client";
export default function Connection({
  notice,
}: {
  notice: (x: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [value, setValue] = useState("");
  if (!open)
    return (
      <Button
        title="连接设置"
        press={() => {
          void storage
            .get("poker-endpoint")
            .then((v) => {
              setValue(v || "");
              setOpen(true);
            })
            .catch(() => notice("无法读取配置"));
        }}
      />
    );
  return (
    <Panel title="房间服务器">
      <Copy>
        模拟器默认连接此电脑。朋友的手机可以填写同一台服务器的安全连接地址，客户端会验证预置公钥。
      </Copy>
      <Field label="安全连接地址" value={value} change={setValue} />
      <Row>
        <Button
          title="保存"
          primary
          press={() =>
            void setEndpoint(value.trim())
              .then(() => {
                setOpen(false);
                notice("已保存");
              })
              .catch(() =>
                notice(
                  "请输入有效的 wss:// 地址，留空恢复默认",
                ),
              )
          }
        />
        <Button title="取消" press={() => setOpen(false)} />
      </Row>
    </Panel>
  );
}
