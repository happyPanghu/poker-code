import type {WalletSliderProps} from "./WalletSlider";
export default function WalletSlider({min,max,value,disabled,change,label="充值数量滑杆"}:WalletSliderProps) {
  return <input type="range" aria-label={label} min={min} max={max} step={1} value={value} disabled={disabled}
    onChange={e=>change(e.currentTarget.valueAsNumber)} style={{width:"100%",height:36,margin:0,accentColor:"#1c57d9"}}/>;
}
