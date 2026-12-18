(function(){
  var dataEl = document.getElementById('screenEditorData');
  var items = [];
  try { items = dataEl ? JSON.parse(dataEl.textContent || '[]') : []; } catch (e) { items = []; }
  if (!items.length) {
    items = [
      {name:"Promo Hamburguesa",type:"video",url:"",duration:12},
      {name:"Bebidas Verano",type:"video",url:"",duration:8},
      {name:"Postre Especial",type:"video",url:"",duration:10}
    ];
  }
  var pxPerSec = 80/5; // initial
  var videoLane = document.getElementById('videoLane');
  var transitionLane = document.getElementById('transitionLane');
  var audioLane = document.getElementById('audioLane');
  var musicLane = document.getElementById('musicLane');
  var titleLane = document.getElementById('titleLane');
  var playhead = document.getElementById('playhead');
  var tracks = document.getElementById('tracks');
  var zoom = document.getElementById('zoomRange');
  var playBtn = document.getElementById('playBtn');
  var timeLabel = document.getElementById('timeLabel');
  var playing = false, playTimer = null, currentSec = 0, totalSec = 30;

  function makeClip(cls, text, left, width) {
    var d = document.createElement('div');
    d.className = 'clip ' + cls;
    d.style.left = left + 'px';
    d.style.width = Math.max(60, width) + 'px';
    d.textContent = text;
    return d;
  }

  function renderTimeline() {
    pxPerSec = (+zoom.value) / 5;
    [videoLane,transitionLane,audioLane,musicLane,titleLane].forEach(function(l){l.innerHTML=''; l.style.minWidth = Math.max(900, totalSec*pxPerSec + 200) + 'px';});
    var left = 10;
    totalSec = 0;
    items.slice(0,5).forEach(function(it, idx){
      var dur = Math.max(3, +it.duration || 8);
      var w = dur * pxPerSec;
      videoLane.appendChild(makeClip('video', it.name, left, w));
      audioLane.appendChild(makeClip('audio', 'Audio: ' + it.name, left, w));
      if (idx < items.length - 1) transitionLane.appendChild(makeClip('transition', 'Disolver', left + w - 25, 50));
      left += w + 8;
      totalSec += dur;
    });
    musicLane.appendChild(makeClip('music', 'Música de fondo comercial', 10, Math.max(240, totalSec*pxPerSec)));
    titleLane.appendChild(makeClip('title', 'Oferta Especial / Precio / Logo', 30, Math.max(180, Math.min(360, totalSec*pxPerSec*0.5))));
    if (totalSec < 1) totalSec = 30;
    updateTime();
  }

  function updateTime() {
    var label = tracks.querySelector('.track-label');
    var offset = label ? label.offsetWidth : 170;
    playhead.style.left = (offset + 10 + currentSec * pxPerSec) + 'px';
    function fmt(s){ s=Math.max(0,Math.floor(s)); var m=Math.floor(s/60), ss=s%60; return (m<10?'0':'')+m+':'+(ss<10?'0':'')+ss; }
    timeLabel.textContent = fmt(currentSec) + ' / ' + fmt(totalSec);
  }

  zoom.addEventListener('input', renderTimeline);
  playBtn.addEventListener('click', function(){
    playing = !playing;
    playBtn.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
    if (playing) {
      playTimer = setInterval(function(){ currentSec += 0.2; if (currentSec >= totalSec) { currentSec = 0; } updateTime(); }, 200);
    } else {
      clearInterval(playTimer);
    }
  });
  document.getElementById('stopBtn').addEventListener('click', function(){ playing=false; clearInterval(playTimer); playBtn.innerHTML='<i class="fa-solid fa-play"></i>'; currentSec=0; updateTime(); });
  var pb=document.getElementById('publishBtn'); if(pb) pb.addEventListener('click', function(){ var s=document.getElementById('statusText'); if(s){ s.textContent='Borrador guardado (editor en desarrollo).'; setTimeout(function(){ s.textContent='Listo para editar'; }, 2500); } });
  document.getElementById('backBtn').addEventListener('click', function(){ currentSec=Math.max(0,currentSec-2); updateTime(); });
  document.getElementById('fwdBtn').addEventListener('click', function(){ currentSec=Math.min(totalSec,currentSec+2); updateTime(); });
  document.getElementById('fsBtn').addEventListener('click', function(){ var p=document.getElementById('player'); if(p.requestFullscreen) p.requestFullscreen(); });

  document.querySelectorAll('.media-card').forEach(function(card){
    card.addEventListener('dragstart', function(e){ e.dataTransfer.setData('text/plain', JSON.stringify({name:card.dataset.name,type:card.dataset.type,url:card.dataset.url,duration:parseInt(card.dataset.duration||'8',10)})); });
  });
  document.querySelectorAll('.track-lane').forEach(function(lane){
    lane.addEventListener('dragover', function(e){ e.preventDefault(); lane.style.backgroundColor='rgba(77,163,255,0.08)'; });
    lane.addEventListener('dragleave', function(){ lane.style.backgroundColor=''; });
    lane.addEventListener('drop', function(e){ e.preventDefault(); lane.style.backgroundColor=''; var raw=e.dataTransfer.getData('text/plain'); if(!raw) return; try { var d=JSON.parse(raw); if(lane.dataset.track==='video'){ items.push(d); renderTimeline(); } else if(lane.dataset.track==='title'){ titleLane.appendChild(makeClip('title', d.name, 20 + Math.random()*120, 160)); } else if(lane.dataset.track==='music'){ musicLane.appendChild(makeClip('music', d.name, 20, 180)); } } catch(err){} });
  });
  var filePick = document.getElementById('filePick');
  var importBtn = document.getElementById('importMediaBtn');
  if (importBtn && filePick) importBtn.addEventListener('click', function(){ filePick.click(); });
  if (filePick) filePick.addEventListener('change', function(e){ var files=e.target.files||[]; Array.prototype.forEach.call(files,function(f){ items.push({name:f.name,type:f.type.indexOf('image')>-1?'photo':'video',url:'',duration:8}); }); renderTimeline(); });

  renderTimeline();
})();
