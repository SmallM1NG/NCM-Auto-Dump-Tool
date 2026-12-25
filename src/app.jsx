import React,{useCallback,useEffect,useRef,useState}from'react';import{createRoot}from'react-dom/client';import{getCurrentWindow}from'@tauri-apps/api/window';import{invoke}from'@tauri-apps/api/core';import{listen}from'@tauri-apps/api/event';import{open}from'@tauri-apps/plugin-dialog';import{openUrl}from'@tauri-apps/plugin-opener';import{Activity,Bell,ChevronLeft,ChevronRight,FolderOpen,Settings,SlidersHorizontal,Upload,FileAudio,FileText,Trash2}from'lucide-react';import logoUrl from'./assets/NADT.png';import logoLightUrl from'./assets/NADT-light.png';import'./app.css';import'./theme.css';
const win=getCurrentWindow();
const IconMin=()=> <svg className="win-icon" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="5.5" width="9" height="1"/></svg>;
const IconMax=()=> <svg className="win-icon" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1"/></svg>;
const IconRestore=()=> <svg className="win-icon" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="3.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1"/><path d="M3.5 3.5V1.5h7v7h-2" fill="none" stroke="currentColor" strokeWidth="1"/></svg>;
const IconClose=()=> <svg className="win-icon" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.2" fill="none"/></svg>;

const EMPTY={download_dir:'',output_dir:'',enable_notification:true,enable_sound:true,enable_tray_flash:true,minimal_metadata:false,embed_lrc:false,shred_mode:false,first_run:false,always_on_top:false,close_to_tray:false,silent_start:false,autostart:false,workers:4,theme:'system',total_processed:0,window:null};
const WORKERS=[1,2,4,6,8];
const blankSlot=()=>({file:'暂无',status:'空闲',progress:0});
const Hint=({text})=><span className="hint" tabIndex={0} onClick={e=>e.preventDefault()}><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.2"/><path d="M8 11.6v.01" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M6.2 6.1a1.8 1.8 0 1 1 2.4 1.7c-.4.15-.6.5-.6.9v.4" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg><span className="tip">{text}</span></span>;
const C=({t,v,x,disabled,hint})=><label className={`check${disabled?' disabled':''}`}><input type="checkbox" checked={v} disabled={disabled} onChange={e=>x(e.target.checked)}/><span>{t}</span>{hint&&<Hint text={hint}/>}</label>;

function WorkerLeds({workerBusy,workers,randomBlink,activeWorkers}){
  const[idleMask,setIdleMask]=useState(0);
  useEffect(()=>{
    if(!randomBlink){setIdleMask(0);return}
    const timer=setInterval(()=>{
      let mask=0;
      for(let i=0;i<workers;i++){if(Math.random()<0.45)mask|=(1<<i)}
      setIdleMask(mask);
    },220);
    return()=>{clearInterval(timer);setIdleMask(0)};
  },[randomBlink,workers]);
  return <div className="worker-leds" aria-label={`活跃线程 ${activeWorkers}/${workers}`}>
    {workerBusy.map((busy,i)=>{
      const cls=busy?'busy':(randomBlink?(idleMask&(1<<i)?'idle-on':'idle-off'):'idle-off');
      return <span key={i} className={`worker-led ${cls}`}/>;
    })}
  </div>;
}

function App(){
  const[cfg,setCfg]=useState(EMPTY);
  const[resolvedTheme,setResolvedTheme]=useState('dark');
  const[running,setRunning]=useState(false),[maximized,setMaximized]=useState(false),[logs,setLogs]=useState([]),[starMsg,setStarMsg]=useState(0),[autoScroll,setAutoScroll]=useState(true),[queue,setQueue]=useState({waiting:0,processed:0,slots:Array.from({length:8},blankSlot)}),[settingsOpen,setSettingsOpen]=useState(false),[settingsPage,setSettingsPage]=useState(()=>{try{const v=Number(localStorage.getItem('nadt.settings_page'));return v===1||v===2?v:0}catch{return 0}}),[settingsDir,setSettingsDir]=useState(1),[batchDone,setBatchDone]=useState(false),[total,setTotal]=useState(0),[version,setVersion]=useState(''),[dragging,setDragging]=useState(false),[dropInfo,setDropInfo]=useState(null),[dropShown,setDropShown]=useState(false),[updateNotice,setUpdateNotice]=useState(false),[updateState,setUpdateState]=useState('none'),[hasUpdate,setHasUpdate]=useState(false),[latestVersion,setLatestVersion]=useState(''),[updateCountdown,setUpdateCountdown]=useState(10);
  const latest=useRef(EMPTY);
  const dirty=useRef(false);
  const batchDoneRef=useRef(false);
  const themeNames={dark:'深色模式',light:'浅色模式',system:'跟随系统'};
  const themeOrder=['dark','light','system'];
  const theme=themeNames[cfg.theme]||themeNames.dark;
   const releaseUrl='https://github.com/SmallM1NG/NCM-Auto-Dump-Tool/releases/latest';
   const normalizeVersion=v=>String(v||'0.0.0').replace(/^v/i,'').split(/[+-]/)[0].split('.').map(x=>parseInt(x,10)||0);
   const isNewer=(latest,current)=>{const a=normalizeVersion(latest),b=normalizeVersion(current);for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return false};
   const checkForUpdate=async manual=>{
     let countdownTimer=null;
     if(manual){setUpdateNotice(true);setUpdateState('checking');setUpdateCountdown(10);countdownTimer=setInterval(()=>setUpdateCountdown(v=>Math.max(0,v-1)),1000)}
     const controller=new AbortController();
     const timeout=setTimeout(()=>controller.abort(),10000);
     try{
       const response=await fetch('https://api.github.com/repos/SmallM1NG/NCM-Auto-Dump-Tool/releases/latest',{headers:{Accept:'application/vnd.github+json'},signal:controller.signal});
       if(!response.ok)throw new Error(`HTTP ${response.status}`);
       const release=await response.json();
       setLatestVersion(release.tag_name||'');const available=isNewer(release.tag_name,version);
       setUpdateState(available?'available':'none');
       setHasUpdate(available);
     }catch(e){
       setHasUpdate(false);
       if(manual)setUpdateState(e.name==='AbortError'?'timeout':'error');
     }finally{clearTimeout(timeout);if(countdownTimer)clearInterval(countdownTimer)}
   };
  useEffect(()=>{
    const mode=cfg.theme||'dark';
    const media=window.matchMedia('(prefers-color-scheme: dark)');
    const apply=()=>{const next=mode==='system'?(media.matches?'dark':'light'):mode;document.documentElement.dataset.theme=next;setResolvedTheme(next)};
    apply();
    if(mode!=='system')return;
    media.addEventListener?.('change',apply);
    return()=>media.removeEventListener?.('change',apply);
  },[cfg.theme]);
   useEffect(()=>{if(version)checkForUpdate(false)},[version]);
  const useShown=open=>{
    const[mounted,setMounted]=useState(false),[shown,setShown]=useState(false);
    useEffect(()=>{
      if(open){setMounted(true);const id=requestAnimationFrame(()=>setShown(true));return()=>cancelAnimationFrame(id)}
      setShown(false);
      const timer=setTimeout(()=>setMounted(false),150);
      return()=>clearTimeout(timer);
    },[open]);
    return[mounted,shown];
  };
  const settingsRef=useRef(null),updateRef=useRef(null);
  const[settingsMounted,settingsShown]=useShown(settingsOpen);
  const[updateMounted,updateShown]=useShown(updateNotice);
  useEffect(()=>{if(settingsShown)settingsRef.current?.focus()},[settingsShown]);
  useEffect(()=>{if(updateShown)updateRef.current?.focus()},[updateShown]);
  useEffect(()=>{
    const onKey=e=>{
      if(e.key!=='Escape')return;
      if(settingsOpen)setSettingsOpen(false);
      if(updateNotice)setUpdateNotice(false);
    };
    window.addEventListener('keydown',onKey,true);
    return()=>window.removeEventListener('keydown',onKey,true);
  },[settingsOpen,updateNotice]);

  const persist=useCallback(async next=>{
    dirty.current=false;
    try{await invoke('save_config',{config:next})}catch(e){console.error(e)}
  },[]);

  /** Persist pending edits, typically when an input loses focus. */
  const flush=useCallback(()=>{
    if(dirty.current)persist(latest.current);
  },[]);

  const ext=p=>String(p).split('.').pop().toLowerCase();
  // Keep the overlay mounted while it fades out, then drop it. `dragging`
  // toggles the shown class, `mounted` controls whether it exists at all.
  const[dropMounted,setDropMounted]=useState(false);
  useEffect(()=>{
    if(dragging){setDropMounted(true);const id=requestAnimationFrame(()=>setDropShown(true));return()=>cancelAnimationFrame(id)}
    setDropShown(false);
    const t=setTimeout(()=>setDropMounted(false),150);
    return()=>clearTimeout(t);
  },[dragging]);  /** Split hovered/dropped paths into the ones we act on and the ones we skip. */
  const classify=paths=>{
    const ncm=[], lrc=[], other=[];
    for(const p of paths){const e=ext(p);if(e==='ncm')ncm.push(p);else if(e==='lrc')lrc.push(p);else other.push(p)}
    return {ncm,lrc,other,total:paths.length};
  };
  const handleDrop=async paths=>{
    const {ncm}=classify(paths);
    if(!ncm.length)return;
    try{await invoke('enqueue_files',{paths:ncm})}catch(e){console.error(e)}
  };

  useEffect(()=>{
     // Every listener is collected so cleanup cannot miss one.
     const unlisteners=[];
     listen('log-message',e=>setLogs(xs=>[...xs,String(e.payload)].slice(-200))).then(f=>unlisteners.push(f));
     listen('queue-state',e=>{
       const p=e.payload||{};
       const queued=typeof p.queued==='number'?p.queued:undefined;
       if(queued>0&&batchDoneRef.current){
         batchDoneRef.current=false;setBatchDone(false);
         setQueue(q=>({...q,...p,waiting:queued,slots:Array.from({length:8},blankSlot)}));
       }else{
         setQueue(q=>({...q,...p,waiting:queued??q.waiting}));
       }
     }).then(f=>unlisteners.push(f));
     listen('queue-progress',e=>{
       const x=e.payload||{};
       if(typeof x.total==='number'&&x.total>0){setTotal(x.total);latest.current.total_processed=x.total}
       const done=x.state==='completed'||x.state==='failed';
       let resetSlots=false;
       if(!done&&batchDoneRef.current){batchDoneRef.current=false;setBatchDone(false);resetSlots=true}
       setQueue(q=>{
         const slots=resetSlots?Array.from({length:8},blankSlot):[...(q.slots||Array.from({length:8},blankSlot))];
         const i=Number.isInteger(x.slot)?x.slot:0;
         slots[i]={file:x.file||slots[i]?.file||'暂无',status:x.status||slots[i]?.status||'空闲',progress:done?(x.state==='completed'?100:0):(typeof x.progress==='number'?x.progress:slots[i]?.progress||0)};
         const waiting=x.queued??q.waiting;
         if(done&&waiting===0){
           const anyBusy=slots.some(s=>s.status&&!['空闲','已停止','已完成','失败','跳过'].includes(s.status)&&!s.status.startsWith('失败'));
           if(!anyBusy){batchDoneRef.current=true;setBatchDone(true)}
         }
         return{...q,waiting,processed:typeof x.processed==='number'?x.processed:q.processed,slots};
       });
     }).then(f=>unlisteners.push(f));
     // Native file drag-and-drop: Tauri reports the hovered paths, and the
     // overlay only stays up while the pointer is over the window.
     const onDragEnter=e=>{setDragging(true);setDropInfo(classify(e.payload?.paths||[]))};
     listen('tauri://drag-enter',onDragEnter).then(f=>unlisteners.push(f));
     listen('tauri://drag-over',onDragEnter).then(f=>unlisteners.push(f));
     listen('tauri://drag-leave',()=>{setDragging(false);setDropInfo(null)}).then(f=>unlisteners.push(f));
     listen('tauri://drag-drop',e=>{setDragging(false);setDropInfo(null);handleDrop(e.payload?.paths||[])}).then(f=>unlisteners.push(f));
    invoke('get_config').then(x=>{
      setTotal(x.total_processed||0);
      const loaded={...EMPTY,total_processed:x.total_processed||0,window:x.window??null,download_dir:x.download_dir||'',output_dir:x.output_dir||'',enable_notification:x.enable_notification??true,enable_sound:x.enable_sound!==false,enable_tray_flash:x.enable_tray_flash??true,embed_lrc:!!x.embed_lrc,shred_mode:!!x.shred_mode,always_on_top:!!x.always_on_top,close_to_tray:!!x.close_to_tray,silent_start:!!x.silent_start,autostart:!!x.autostart,workers:WORKERS.includes(x.workers)?x.workers:4,theme:['dark','light','system'].includes(x.theme)?x.theme:'system',minimal_metadata:!!x.minimal_metadata};
      latest.current=loaded;
      setCfg(loaded);
    }).catch(console.error);
    win.isMaximized().then(setMaximized).catch(()=>{});
    // A silent start begins monitoring before this window is even shown.
    invoke('is_monitoring').then(v=>{if(v)setRunning(true)}).catch(()=>{});
    // Backfill anything logged before the listener above was attached, while
    // keeping any lines that arrived in the meantime.
    invoke('get_logs').then(xs=>{if(Array.isArray(xs)&&xs.length)setLogs(cur=>[...xs,...cur].slice(-200))}).catch(()=>{});
    import('@tauri-apps/api/app').then(m=>m.getVersion()).then(setVersion).catch(()=>{});
    const un=win.onResized(()=>{win.isMaximized().then(setMaximized).catch(()=>{})});
    return()=>{un.then(f=>f()).catch(()=>{});unlisteners.forEach(u=>{try{u()}catch{}})};
  },[]);

  const logEnd=useRef(null);
  useEffect(()=>{if(autoScroll&&logEnd.current)logEnd.current.scrollIntoView({block:'end'})},[logs,autoScroll]);
  const starMessages=['By 小小小小铭','如果喜欢可以给个 Star 谢谢喵','可手动拖拽 NCM 文件至界面'];
  useEffect(()=>{const timer=setInterval(()=>setStarMsg(i=>(i+1)%starMessages.length),5000);return()=>clearInterval(timer)},[starMessages.length]);
  const workerBusy=queue.slots.slice(0,cfg.workers).map(s=>Boolean(s.status&&!['空闲','已停止','已完成','失败','跳过'].includes(s.status)&&!s.status.startsWith('失败')));
  const activeWorkers=workerBusy.filter(Boolean).length;
  const randomBlink=!running||(activeWorkers===0&&queue.waiting===0&&batchDone);
  useEffect(()=>{
    if(!running){batchDoneRef.current=false;setBatchDone(false)}
  },[running]);

  const update=(patch,immediate)=>{
    // Compute the next config outside the state updater: running side effects    // inside a setState updater is unsafe (it may run twice in StrictMode, and
    // it executes during render rather than in an effect).
    const next={...latest.current,...patch};
    latest.current=next;
    setCfg(next);
    if(immediate){persist(next)}else{dirty.current=true}
  };

  const browse=async key=>{
    const p=await open({directory:true,multiple:false});
    if(!p)return;
    // 下载目录必须解析为真实的 VipSongsDownload；选择父级根目录时
    // 自动定位其下的同名文件夹，解析失败则不保存错误路径。
    if(key==='download_dir'){
      try{
        const resolved=await invoke('resolve_download_dir',{path:p});
        if(!resolved){appendLog('ERROR','所选目录无效：请选择包含 VipSongsDownload 的下载根目录，或直接选择 VipSongsDownload 文件夹');return}
        update({[key]:resolved},true);
      }catch(e){console.error(e)}
    }else{
      update({[key]:p},true);
    }
  };
  const appendLog=(level,message)=>setLogs(xs=>[...xs,`[${new Date().toLocaleTimeString('zh-CN',{hour12:false})}] [${level}] ${message}`].slice(-200));
  const start=async()=>{
    // Keep the session tally: only the pending depth and progress reset.
    try{await invoke('save_config',{config:latest.current});setQueue(q=>({...q,waiting:0,slots:Array.from({length:8},blankSlot)}));await invoke('start_monitor');setRunning(true)}catch(e){console.error(e)}
  };
  const stop=async()=>{
    try{await invoke('stop_monitor');setRunning(false);setQueue(q=>({...q,waiting:0,slots:q.slots.map(s=>s.status==='空闲'?s:{...s,status:'已停止'})}))}catch(e){console.error(e)}  };
  const toggle=()=>running?stop():start();
  const act=fn=>e=>{e.preventDefault();e.stopPropagation();fn()};

  return <div className="app-shell">
    <div className="titlebar" data-tauri-drag-region onMouseDown={e=>{
      // 只处理单击拖动。双击必须让给 Tauri 自己的处理：它在 document 上
      // 监听 mousedown，detail===2 时调用 internal_toggle_maximize。冒泡顺序是
      // 先本元素后 document，所以这里若不主动让开，startDragging() 会和最大化
      // 同时触发，窗口先变大再被拖动逻辑拉回，看起来就是闪一下。
      if(e.button!==0||e.detail!==1)return;
      if(e.target.closest('.window-actions,.update-version'))return;
      win.startDragging();
    }}>
      <div className="brand"><img className="brand-logo" src={resolvedTheme==='light'?logoLightUrl:logoUrl} alt="NADT"/><span className="brand-title">NADT</span><button type="button" className="brand-version update-version" onClick={()=>checkForUpdate(true)} title={hasUpdate?'有新版本可用':'检查更新'}>v{version}{hasUpdate&&<i className="update-dot"/>}</button></div>
      <div className="titlebar-right">
        <div className="window-actions">
          <button type="button" className="win-btn" aria-label="最小化" onClick={act(()=>win.minimize())}><IconMin/></button>
          <button type="button" className="win-btn" aria-label={maximized?'还原':'最大化'} onClick={act(()=>win.toggleMaximize())}>{maximized?<IconRestore/>:<IconMax/>}</button>
          <button type="button" className={`win-btn${cfg.close_to_tray?'':' close'}`} aria-label={cfg.close_to_tray?'最小化到托盘':'关闭'} onClick={act(()=>{flush();if(cfg.close_to_tray){invoke('hide_window').catch(console.error)}else{invoke('quit_app').catch(console.error)}})}><IconClose/></button>
        </div>
      </div>
    </div>
    <main className="window">
      <section className="card directories"><h2>目录选择</h2>
        <label><span className="directory-label">下载目录<Hint text={'选择网易云的下载目录\n请选择到 VipSongsDownload 文件夹'}/></span><div className="path"><input value={cfg.download_dir} onChange={e=>update({download_dir:e.target.value})} onBlur={flush} placeholder="选择下载目录"/><button className="browse-btn" onClick={()=>browse('download_dir')}><FolderOpen size={13} strokeWidth={2.25} aria-hidden="true"/><span>浏览</span></button></div></label>
        <label>输出目录<div className="path"><input value={cfg.output_dir} onChange={e=>update({output_dir:e.target.value})} onBlur={flush} placeholder="选择输出目录"/><button className="browse-btn" onClick={()=>browse('output_dir')}><FolderOpen size={13} strokeWidth={2.25} aria-hidden="true"/><span>浏览</span></button></div></label>
      </section>
      <section className="card overview-card">
        <h2>统计信息</h2>
        <div className="overview-grid">
          <div className="overview-col overview-ring-col">
            <WorkerLeds workerBusy={workerBusy} workers={cfg.workers} randomBlink={randomBlink} activeWorkers={activeWorkers}/>
            <span className="overview-label"><em className="overview-state">{!running?'未启用...':(activeWorkers>0?'处理中...':'等待中...')}</em> 活跃线程 <b>{activeWorkers}/{cfg.workers}</b></span>
          </div>
          <div className="overview-divider"/>
          <div className="overview-col overview-count-col">
            <b className="overview-num">{total}</b>
            <span className="overview-label">已处理曲目</span>
          </div>
        </div>
      </section>
      <section className="card log-card"><div className="log-head"><h2>运行日志</h2><div className="log-actions"><button type="button" className="log-clear" onClick={()=>setLogs([])} title="清理当前显示的日志" aria-label="清理当前显示的日志"><Trash2 size={14} strokeWidth={2} aria-hidden="true"/><span>清空</span></button><label className="log-auto"><input type="checkbox" checked={autoScroll} onChange={e=>setAutoScroll(e.target.checked)}/><span>自动滚动</span></label></div></div><pre className="log-box">{logs.length?logs.map((line,i)=><React.Fragment key={i}><span className={line.includes('[ERROR]')?'log-error':''}>{line}</span>{i<logs.length-1?'\n':''}</React.Fragment>):'暂无日志'}<span ref={logEnd}/></pre></section>
      <section className="card queue-card"><div className="queue-head"><h2>队列状态</h2><span className="queue-counts"><b>{queue.waiting}</b> 等待 / <b>{queue.processed}</b> 已完成</span></div><div className={`queue-slots${cfg.workers>4?' scroll':''}`}>{queue.slots.slice(0,cfg.workers).map((slot,i)=><div className="queue-slot" key={i}><div className="queue-current"><span className="queue-idx">#{i+1}</span><span className="queue-file" title={slot.file}>{slot.file}</span><b className="queue-status" title={slot.status}>{slot.status}</b></div><div className="progress-track"><i style={{width:`${slot.progress}%`}}/></div></div>)}</div></section>
      <footer>
        <a className="gh-link" href="https://github.com/SmallM1NG/NCM-Auto-Dump-Tool" target="_blank" rel="noreferrer" onClick={e=>{e.preventDefault();openUrl('https://github.com/SmallM1NG/NCM-Auto-Dump-Tool')}} aria-label="GitHub"><svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg><span key={starMsg} className="star-message">{starMessages[starMsg]}</span></a>
        <div className="footer-actions"><button type="button" className="secondary settings-entry" disabled={running} onMouseDown={e=>{if(running)return;act(()=>setSettingsOpen(true))(e)}}><Settings size={14} strokeWidth={2.25} aria-hidden="true"/><span>软件设置</span></button><button className={running?'danger':'primary'} onClick={toggle}><Activity className={`mon-icon${running?' beating':''}`} size={14} strokeWidth={2.25} aria-hidden="true"/><span>{running?'停止监控':'启用监控'}</span></button></div>
      </footer>
    </main>
    {settingsMounted&&<div ref={settingsRef} tabIndex={-1} className={`settings-overlay${settingsShown?' shown':''}`} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setSettingsOpen(false)}}} onMouseDown={()=>setSettingsOpen(false)}>
      <div className="settings-card" onMouseDown={e=>e.stopPropagation()}>
        <div className="settings-nav">
          <button type="button" aria-label="上一页" onClick={()=>{setSettingsDir(-1);setSettingsPage(p=>{const next=(p+2)%3;try{localStorage.setItem('nadt.settings_page',String(next))}catch{}return next})}}><ChevronLeft size={16}/></button>
          <h2>
            {settingsPage===0&&<FileAudio size={15}/>}
            {settingsPage===1&&<Bell size={15}/>}
            {settingsPage===2&&<SlidersHorizontal size={15}/>}
            <span>{['输出设置','通知设置','其他设置'][settingsPage]}</span>
          </h2>
          <button type="button" aria-label="下一页" onClick={()=>{setSettingsDir(1);setSettingsPage(p=>{const next=(p+1)%3;try{localStorage.setItem('nadt.settings_page',String(next))}catch{}return next})}}><ChevronRight size={16}/></button>
        </div>
        <div className="settings-body">
          <div className={`settings-page-item${settingsPage===0?` active ${settingsDir>0?'slide-next':'slide-prev'}`:''}`} aria-hidden={settingsPage!==0}>
            <div className="settings-list">
              <C t="极简模式" hint="Tag只保留title artist cover lyric字段" v={cfg.minimal_metadata} x={v=>update({minimal_metadata:v},true)}/>
              <C t="写入 LRC 歌词文件" v={cfg.embed_lrc} x={v=>update({embed_lrc:v},true)}/>
              <C t="删除原始文件" v={cfg.shred_mode} x={v=>update({shred_mode:v},true)}/>
            </div>
          </div>
          <div className={`settings-page-item${settingsPage===1?` active ${settingsDir>0?'slide-next':'slide-prev'}`:''}`} aria-hidden={settingsPage!==1}>
            <div className="settings-list">
              <C t="启用系统通知" v={cfg.enable_notification} x={v=>update({enable_notification:v},true)}/>
              <C t="启用系统通知提示音" v={cfg.enable_sound} x={v=>update({enable_sound:v},true)} disabled={!cfg.enable_notification}/>
              <C t="启用托盘图标闪烁" v={cfg.enable_tray_flash} x={v=>update({enable_tray_flash:v},true)}/>
            </div>
          </div>
          <div className={`settings-page-item${settingsPage===2?` active ${settingsDir>0?'slide-next':'slide-prev'}`:''}`} aria-hidden={settingsPage!==2}>
            <div className="settings-list">
              <C t="窗口置顶" v={cfg.always_on_top} x={v=>{update({always_on_top:v},true);invoke('set_always_on_top',{enabled:v}).catch(console.error)}}/>
              <C t="托盘驻留" v={cfg.close_to_tray} x={v=>update({close_to_tray:v},true)}/>
              <C t="开机启动" v={cfg.autostart} x={v=>{update({autostart:v},true);invoke('set_autostart',{enabled:v}).catch(console.error)}}/>
              <C t="静默启动" hint="以托盘模式启动，并自动启动监控" v={cfg.silent_start} x={v=>update({silent_start:v},true)}/>
            </div>
            <div className="settings-group"><span>处理线程</span><div className="worker-switch" role="group" aria-label="处理线程">{WORKERS.map(n=><button type="button" key={n} className={cfg.workers===n?'active':''} onClick={()=>update({workers:n},true)}>{n}</button>)}</div></div>
            <div className="settings-group"><span>主题</span><div className="theme-switch" role="group" aria-label="主题">{[['dark','深色'],['light','浅色'],['system','跟随系统']].map(([id,label])=><button type="button" key={id} className={cfg.theme===id?'active':''} onClick={()=>update({theme:id},true)}>{label}</button>)}</div></div>
            <button type="button" className="danger sweep-button" onMouseDown={act(()=>invoke('clear_notification_registry').catch(console.error))}><Trash2 size={14} strokeWidth={2.25} aria-hidden="true"/><span>注册表清理</span></button>
          </div>
        </div>
      </div>
    </div>}
     {updateMounted&&<div ref={updateRef} className={`update-overlay${updateShown?' shown':''}`} tabIndex={-1} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setUpdateNotice(false)}}} onMouseDown={()=>setUpdateNotice(false)}><div className="update-card" onMouseDown={e=>e.stopPropagation()}><h2>{updateState==='checking'?'正在检查更新':updateState==='available'?'检测到新版本':updateState==='timeout'||updateState==='error'?'查询失败':'当前已是最新版本'}</h2><p>{updateState==='checking'?'正在查询 GitHub 最新版本，请稍候':updateState==='available'?<span>发现新版本 <b className="latest-version">{latestVersion||'v0.2.0'}</b>，是否打开浏览器下载？</span>:updateState==='timeout'?'连接超时，超过10秒未能完成查询':updateState==='error'?'查询失败，请稍后重试':'未检测到版本更新'}</p>{updateState==='checking'&&<div className="update-countdown">将在 {updateCountdown} 秒后超时</div>}<div className="update-actions">{updateState==='available'&&<button className="secondary" onClick={()=>setUpdateNotice(false)}>否</button>}{updateState==='available'&&<button className="primary" onClick={()=>{setUpdateNotice(false);openUrl(releaseUrl)}}>是</button>}{updateState!=='available'&&updateState!=='checking'&&<button className="primary" onClick={()=>setUpdateNotice(false)}>确定</button>}</div></div></div>}{dropMounted&&<div className={`drop-overlay${dropShown?' shown':''}`}>
      <div className="drop-card">
        <Upload className="drop-icon" size={38} strokeWidth={1.5} aria-hidden="true"/>
        <div className="drop-title">松开以加入队列</div>
        <div className="drop-hint">支持 .ncm 文件，同名 .lrc 会自动写入歌词</div>
        {dropInfo&&dropInfo.total>0&&<div className="drop-list">
          {dropInfo.ncm.length>0&&<span className="drop-tag ok"><FileAudio size={12} aria-hidden="true"/>{dropInfo.ncm.length} 个 NCM</span>}
          {dropInfo.lrc.length>0&&<span className="drop-tag ok"><FileText size={12} aria-hidden="true"/>{dropInfo.lrc.length} 个 LRC</span>}
          {dropInfo.other.length>0&&<span className="drop-tag bad">{dropInfo.other.length} 个不支持</span>}
        </div>}
      </div>
    </div>}
  </div>
}
createRoot(document.getElementById('root')).render(<App/>);
