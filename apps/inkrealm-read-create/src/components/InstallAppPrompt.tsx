import { useEffect,useState } from 'react';
import { Download, X } from 'lucide-react';
import { useIsPwaMode } from '../hooks/useIsPwaMode';

type BeforeInstallPromptEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};

export default function InstallAppPrompt(){
  const installed=useIsPwaMode();
  const [prompt,setPrompt]=useState<BeforeInstallPromptEvent|null>(null);
  const [hint,setHint]=useState('');
  const [dismissed,setDismissed]=useState(false);
  useEffect(()=>{
    const ua=window.navigator.userAgent.toLowerCase();
    setHint(/iphone|ipad|ipod/.test(ua)?'In Safari, tap Share, then Add to Home Screen.':/android/.test(ua)?'Use Install when your browser offers it, or choose Install app from the browser menu.':'Use the install icon in your browser address bar or menu.');
    const onPrompt=(event:Event)=>{event.preventDefault();setPrompt(event as BeforeInstallPromptEvent);};
    window.addEventListener('beforeinstallprompt',onPrompt);
    return()=>window.removeEventListener('beforeinstallprompt',onPrompt);
  },[]);
  if(installed||dismissed)return null;
  const install=async()=>{
    if(!prompt)return;
    await prompt.prompt();
    await prompt.userChoice;
    setPrompt(null);setDismissed(true);
  };
  return <aside aria-label="Install INKREALM" className="fixed bottom-20 right-3 z-[55] w-[min(340px,calc(100vw-1.5rem))] rounded-2xl border border-[#6b51b7] bg-[#17132e] p-4 text-[#f8f0ff] shadow-2xl md:bottom-5">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-[#e8c879]">Take INKREALM with you</p><h2 className="mt-1 font-black">Install the app</h2><p className="mt-2 text-xs leading-5 text-[#c9bedb]">{hint}</p></div><button aria-label="Dismiss install prompt" onClick={()=>setDismissed(true)} className="rounded-lg border border-[#49356f] p-1.5"><X size={15}/></button></div>
    {prompt&&<button onClick={()=>void install()} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#5D3FD3] px-3 py-2 text-xs font-extrabold text-white"><Download size={15}/> Install INKREALM</button>}
  </aside>;
}
