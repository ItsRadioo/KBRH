/* KBRH chat navigation badge + floating chat; consolidated to reduce script requests. */
/* KBRH staff chat: lightweight cross-page unread indicator. */
(()=>{'use strict';
if(typeof auth==='undefined'||typeof db==='undefined')return;
let stopRooms=null,stopReads=[];const times=new Map();let rooms=[];let subscribedRoomIds="";
function show(){let count=0;for(const r of rooms){const last=r.lastMessageAt?.toMillis?.()||0;if(r.lastSenderUid!==auth.currentUser?.uid&&last>(times.get(r.id)||0))count++;}
window.dispatchEvent(new CustomEvent('kbrh-chat-unread',{detail:count}));
document.querySelectorAll('a[href="chat.html"]').forEach(a=>{let b=a.querySelector('.chat-nav-count');if(!count){b?.remove();return;}if(!b){b=document.createElement('span');b.className='chat-nav-count';b.setAttribute('aria-label','Unread conversations');a.append(' ',b);}b.textContent=String(count);});}
function reset(){stopRooms?.();stopRooms=null;stopReads.forEach(f=>f());stopReads=[];times.clear();rooms=[];subscribedRoomIds="";show();}
auth.onAuthStateChanged(user=>{reset();if(!user)return;stopRooms=db.collection('kbrhChatConversations').where('memberUids','array-contains',user.uid).onSnapshot(s=>{rooms=s.docs.map(d=>({id:d.id,...d.data()}));const nextIds=rooms.map(r=>r.id).sort().join("|");if(nextIds===subscribedRoomIds){show();return;}subscribedRoomIds=nextIds;stopReads.forEach(f=>f());stopReads=[];for(const r of rooms){stopReads.push(db.collection('kbrhChatConversations').doc(r.id).collection('reads').doc(user.uid).onSnapshot(d=>{times.set(r.id,d.exists?(d.data().readAt?.toMillis?.()||0):0);show();},()=>{}));}show();},e=>console.warn('Chat badge unavailable:',e.message));});
})();

/* The inbox and each conversation keep independent frames. */
(() => {
  if (location.pathname.split('/').pop() === 'chat.html' || window.parent !== window) return;

  function init() {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'chat-floating.css?v=5.62';
    document.head.append(css);

    if (document.getElementById('kbrh-chat-launch')) return;
    const launch = document.createElement('button');
    launch.id = 'kbrh-chat-launch';
    launch.type = 'button';
    launch.textContent = '✉';
    launch.setAttribute('aria-label', 'Staff messages');
    launch.setAttribute('aria-expanded', 'false');
    launch.setAttribute('aria-controls', 'kbrh-chat-inbox');
    const dock = document.createElement('div');
    dock.id = 'kbrh-chat-dock';
    document.body.append(launch, dock);
    const windows = new Map();
    const phone = matchMedia('(max-width: 700px)');

    function setExpanded(item, expanded) {
      item.panel.classList.toggle('minimized', !expanded);
      item.toggle.setAttribute('aria-expanded', String(expanded));
      item.frame.contentWindow?.postMessage({type:'kbrh-chat-visibility', visible:expanded}, location.origin);
      launch.setAttribute('aria-expanded', String(windows.has('') && !windows.get('').panel.classList.contains('minimized')));
    }

    function show(item) {
      if (phone.matches) {
        for (const other of windows.values()) if (other !== item) setExpanded(other, false);
      }
      setExpanded(item, true);
      item.panel.scrollIntoView({block:'nearest', inline:'nearest'});
    }

    function openWindow(id, name) {
      if (windows.has(id)) {
        show(windows.get(id));
        return;
      }
      const panel = document.createElement('section');
      panel.className = 'kbrh-chat-window';
      panel.setAttribute('aria-label', name);
      if (!id) panel.id = 'kbrh-chat-inbox';

      const bar = document.createElement('div');
      bar.className = 'kbrh-chat-bar';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = name;
      toggle.title = 'Minimize or restore ' + name;
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Close ' + name);
      bar.append(toggle, close);

      const frame = document.createElement('iframe');
      frame.title = name;
      const params = new URLSearchParams({floating:'1', v:'5.62'});
      if (id) params.set('room', id);
      frame.src = 'chat.html?' + params;
      panel.append(bar, frame);
      const item = {panel, frame, toggle};
      windows.set(id, item);
      frame.addEventListener('load', () => setExpanded(item, !panel.classList.contains('minimized')));
      toggle.onclick = () => panel.classList.contains('minimized') ? show(item) : setExpanded(item, false);
      close.onclick = () => {
        windows.delete(id);
        panel.remove();
        if (!id) launch.setAttribute('aria-expanded', 'false');
        launch.focus({preventScroll:true});
      };
      dock.append(panel);
      show(item);
    }

    launch.onclick = () => {
      const inbox = windows.get('');
      if (inbox && !inbox.panel.classList.contains('minimized')) setExpanded(inbox, false);
      else openWindow('', 'Staff messages');
    };
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== windows.get('')?.frame.contentWindow ||
          event.data?.type !== 'kbrh-chat-open' || typeof event.data.id !== 'string' ||
          !/^[\w-]{1,300}$/.test(event.data.id) || typeof event.data.name !== 'string') return;
      openWindow(event.data.id, event.data.name);
    });
    phone.addEventListener('change', event => {
      if (!event.matches) return;
      const expanded = [...windows.values()].filter(item => !item.panel.classList.contains('minimized'));
      for (const item of expanded.slice(0, -1)) setExpanded(item, false);
    });
    window.addEventListener('kbrh-chat-unread', event => {
      const count = event.detail;
      launch.dataset.unread = count ? (count > 99 ? '99+' : String(count)) : '';
      launch.setAttribute('aria-label', count ? 'Staff messages, ' + count + ' unread conversations' : 'Staff messages');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
