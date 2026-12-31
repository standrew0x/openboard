const paths={
 search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
 tag:'M20 13 11 22 2 13V3h10l8 10ZM7 8h.01',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
 clip:'m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9',
 column:'M3 4h18v16H3zM3 9h18M9 9v11M15 9v11',
 checklist:'M9 6h12M9 12h12M9 18h12m-18-12 2 2 3-4m-5 8 2 2 3-4m-5 8 2 2 3-4',
 board:'M3 4h7v16H3zM14 4h7v10h-7z',
 burrow:'M3 20h18M5 20v-7a7 7 0 0 1 14 0v7M9 20v-6a3 3 0 0 1 6 0v6',
 close:'m6 6 12 12M6 18 18 6',
 film:'M3 5h18v14H3zM10 9l5 3-5 3z',
 picture:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 8h.01',
 connect:'M4 18 19 5M11 5h8v8M2 17h5v5H2z',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 restore:'M4 4v6h6M4 10a9 9 0 1 1 1 9M12 7v6l4 2',
 help:'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 18h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
 quit:'M9 4H3v16h6m6-13 5 5-5 5M7 12h13',
 export:'M12 15V2m-4 4 4-4 4 4M4 13v8h16v-8',
 backup:'M3 7h18V3H3zM5 7v14h14V7M9 11h6',
 section:'M3 7V3h18v4M3 11v10h18V11M7 7h10',
 sun:'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19',
 moon:'M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z',
 monitor:'M3 4h18v13H3zM8 21h8M12 17v4',
 focus:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
 exitFocus:'M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5',
 settings:'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6',
 repair:'M14 6a5 5 0 0 0-6 6l-5 5 4 4 5-5a5 5 0 0 0 6-6l-3 3-3-1-1-3z',
 panel:'M3 4h18v16H3zM15 4v16M17.5 8h1M17.5 11h1M17.5 14h1',
};
export const uiIcon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.board}"/></svg>`;
export function studioLibrary({state,$,icon,escape,openBoard,reset,order=b=>b,readPref=()=>[],writePref=()=>{},boardMenu=()=>{},quick=()=>{}}){
 const folded=new Set(readPref('folded-boards',[])),pinned=new Set(readPref('pinned-boards',[]));
 const query=$('search').value.trim().toLowerCase(),boards=order(state.boards),byId=new Map(boards.map(b=>[b.id,b])),seen=new Set(),rows=[];
 const children=id=>boards.filter(b=>b.parentId===id&&b.id!==id);
 function row(board,depth=0){if(seen.has(board.id))return;seen.add(board.id);const nested=children(board.id),active=state.board?.id===board.id,match=!query||board.title.toLowerCase().includes(query),count=board.itemCount??board.items?.length??0;
  if(match)rows.push(`<div class="board-entry" style="--depth:${Math.min(depth,5)}">${nested.length&&!query?`<button class="fold-board" aria-label="${folded.has(board.id)?'Expand':'Collapse'} ${escape(board.title)}" aria-expanded="${!folded.has(board.id)}" data-fold="${board.id}">${folded.has(board.id)?'›':'⌄'}</button>`:'<span class="fold-spacer"></span>'}<button class="board-link ${active?'active':''}" data-board="${board.id}" aria-label="${escape(board.title)}" title="${escape(board.title)}" ${active?'aria-current="page"':''}>${icon('board')}<span>${escape(board.title)}</span><small>${pinned.has(board.id)?'★ ':''}${count}</small></button><button class="board-row-menu" data-board-options="${board.id}" aria-label="Options for ${escape(board.title)}" title="Board actions">···</button></div>`);
  if(query||!folded.has(board.id))for(const child of nested)row(child,query?0:depth+1);
  else {const mark=child=>{if(seen.has(child.id))return;seen.add(child.id);for(const next of children(child.id))mark(next);};for(const child of nested)mark(child);}
 }
 for(const board of boards)if(!board.parentId||!byId.has(board.parentId))row(board);
 // Cyclic or imported relationships still have an accessible library entry.
 for(const board of boards)if(!seen.has(board.id)&&!boards.some(p=>folded.has(p.id)&&children(p.id).some(ch=>ch.id===board.id)))row(board);
 $('board-count').textContent=boards.length;$('board-filter').hidden=!query&&boards.length<8;$('board-list').innerHTML=rows.join('')||'<p class="library-empty">No matching boards.</p>';
 const shortcuts=$('quick-boards');shortcuts.hidden=false;shortcuts.innerHTML=`<button id="pinned-boards" title="Pinned boards">☆ Pinned <small>${boards.filter(b=>pinned.has(b.id)).length}</small></button><button id="recent-boards" title="Recent boards">◷ Recent</button>`;$('pinned-boards').onclick=()=>quick('pinned');$('recent-boards').onclick=()=>quick('recent');
 for(const el of $('board-list').querySelectorAll('[data-board]'))el.onclick=()=>{reset();openBoard(el.dataset.board);};
 for(const el of $('board-list').querySelectorAll('[data-fold]'))el.onclick=()=>{folded.has(el.dataset.fold)?folded.delete(el.dataset.fold):folded.add(el.dataset.fold);writePref('folded-boards',[...folded]);studioLibrary({state,$,icon,escape,openBoard,reset,order,readPref,writePref,boardMenu,quick});};
 for(const el of $('board-list').querySelectorAll('[data-board-options]'))el.onclick=()=>boardMenu(el.dataset.boardOptions);
}
export function initStudio({$}){
 const setLibrary=closed=>{document.body.classList.toggle('library-closed',closed);$('library-toggle').setAttribute('aria-expanded',String(!closed));$('library-toggle').title=closed?'Show board library':'Hide board library';localStorage.setItem('openboard-library-closed',String(closed));};
 setLibrary(localStorage.getItem('openboard-library-closed')===null?innerWidth<760:localStorage.getItem('openboard-library-closed')==='true');
 $('library-toggle').onclick=()=>setLibrary(!document.body.classList.contains('library-closed'));
 for(const id of ['library-close','library-dismiss'])$(id).onclick=()=>{setLibrary(true);$('library-toggle').focus();};
 // Occasional tools live in one panel so the rail stays a list of boards.
 const more=$('library-more'),panel=$('library-more-panel');
 const setMore=open=>{panel.hidden=!open;more.setAttribute('aria-expanded',String(open));};
 more.onclick=()=>setMore(panel.hidden);
 panel.addEventListener('click',e=>{if(e.target.closest('button'))setMore(false);});
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!e.target.closest('#library-more-panel,#library-more'))setMore(false);},{capture:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.stopImmediatePropagation();setMore(false);more.focus();}},{capture:true});
 for(const slot of document.querySelectorAll('[data-ui-icon]'))slot.innerHTML=uiIcon(slot.dataset.uiIcon);
 for(const [id,label]of [['add-note','Note'],['add-media','Media'],['add-link','Link']]){const span=document.createElement('span');span.textContent=label;$(id).append(span);}
 for(const [id,name]of [['export-board','export'],['backup','backup'],['restore','restore'],['help','help'],['quit','quit']])$(id).insertAdjacentHTML('afterbegin',uiIcon(name));
 // Repeated keyboard commands stay instant; press feedback is pointer-only.
 document.addEventListener('keydown',()=>document.body.classList.add('keyboard-input'),{capture:true});
 document.addEventListener('pointerdown',()=>document.body.classList.remove('keyboard-input'),{capture:true});
}
