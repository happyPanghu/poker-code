import Slider from "@react-native-community/slider";

export type WalletSliderProps = {min:number;max:number;value:number;disabled:boolean;label?:string;change:(n:number)=>void};
export default function WalletSlider({min,max,value,disabled,change,label="充值数量滑杆"}: WalletSliderProps) {
  return <Slider accessibilityLabel={label} minimumValue={min} maximumValue={max}
    value={value} step={1} disabled={disabled} onValueChange={change} style={{height:36}}/>;
}
