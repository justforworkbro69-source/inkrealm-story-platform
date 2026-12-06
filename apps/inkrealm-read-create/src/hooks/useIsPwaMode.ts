import { useEffect, useState } from 'react';

export function useIsPwaMode() {
  const [isPwaMode,setIsPwaMode]=useState(false);
  useEffect(()=>{
    const standalone=window.matchMedia('(display-mode: standalone)');
    const fullscreen=window.matchMedia('(display-mode: fullscreen)');
    const update=()=>{
      const iosStandalone=(window.navigator as Navigator & {standalone?:boolean}).standalone===true;
      setIsPwaMode(standalone.matches||fullscreen.matches||iosStandalone);
    };
    update();
    standalone.addEventListener('change',update);
    fullscreen.addEventListener('change',update);
    return()=>{standalone.removeEventListener('change',update);fullscreen.removeEventListener('change',update);};
  },[]);
  return isPwaMode;
}
