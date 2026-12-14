// Apply before the first paint; changing appearance never edits a board.
(() => {
 const media=matchMedia('(prefers-color-scheme: dark)');
 const get=()=>{try{return localStorage.getItem('openboard-theme')||'system';}catch{return 'system';}};
 const apply=()=>{const preference=get();document.documentElement.dataset.theme=preference==='dark'||preference==='system'&&media.matches?'dark':'light';};
 apply();media.addEventListener('change',apply);
 window.openboardTheme={get,set(value){if(!['light','dark','system'].includes(value))return;try{localStorage.setItem('openboard-theme',value);}catch{}apply();}};
})();
