import { useLayoutEffect } from "react";
import { usePathname } from "expo-router";
import "./appViewport.web.css";
import { installAppViewport } from "./viewportController";

/**
 * 进页即锁定游戏视口宽高，避免 iOS Safari 地址栏伸缩或键盘弹出导致主界面抖动/溢滚；
 * 仅在屏幕旋转或窗口宽度发生显著变化（如桌面拖窗/分屏）时重新锁定。
 */
export function useAppViewport() {
  const atTable = usePathname() === "/table";
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("at-poker-table", atTable);
    return () => root.classList.remove("at-poker-table");
  }, [atTable]);

  useLayoutEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (meta && !meta.content.includes("viewport-fit=")) {
      meta.content += ", viewport-fit=cover";
    }
    return installAppViewport(window, document);
  }, []);
}
