/* TVwise · Comportamiento global de la interfaz */

(function(){
  var btn = document.getElementById('userMenuBtn');
  var wrap = btn ? btn.closest('.user-menu-wrap') : null;
  if (!btn || !wrap) return;
  btn.addEventListener('click', function(e){
    e.stopPropagation();
    var open = wrap.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('click', function(e){ if (!wrap.contains(e.target)) { wrap.classList.remove('open'); btn.setAttribute('aria-expanded','false'); } });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') { wrap.classList.remove('open'); btn.setAttribute('aria-expanded','false'); } });
})();

(function(){
  var backdrop = document.getElementById('tvModalBackdrop');
  var titleEl = document.getElementById('tvModalTitle');
  var msgEl = document.getElementById('tvModalMessage');
  var inputEl = document.getElementById('tvModalInput');
  var okBtn = document.getElementById('tvModalOk');
  var cancelBtn = document.getElementById('tvModalCancel');
  var resolver = null;
  var mode = 'confirm';

  function close(result){
    backdrop.classList.remove('active');
    backdrop.setAttribute('aria-hidden','true');
    inputEl.style.display = 'none';
    inputEl.value = '';
    cancelBtn.style.display = '';
    var r = resolver; resolver = null;
    if (r) r(result);
  }
  function openModal(opts){
    opts = opts || {};
    mode = opts.prompt ? 'prompt' : 'confirm';
    titleEl.textContent = opts.title || (mode === 'prompt' ? 'Ingresar valor' : 'Confirmar acción');
    msgEl.textContent = opts.message || '';
    okBtn.textContent = opts.okText || 'Aceptar';
    cancelBtn.textContent = (opts.cancelText === undefined ? 'Cancelar' : opts.cancelText);
    cancelBtn.style.display = cancelBtn.textContent ? '' : 'none';
    okBtn.className = 'btn ' + (opts.danger ? 'danger' : '');
    inputEl.style.display = mode === 'prompt' ? 'block' : 'none';
    inputEl.value = opts.defaultValue || '';
    backdrop.classList.add('active');
    backdrop.setAttribute('aria-hidden','false');
    setTimeout(function(){ (mode === 'prompt' ? inputEl : okBtn).focus(); }, 30);
    return new Promise(function(resolve){ resolver = resolve; });
  }
  okBtn.addEventListener('click', function(){ close(mode === 'prompt' ? inputEl.value : true); });
  cancelBtn.addEventListener('click', function(){ close(mode === 'prompt' ? null : false); });
  backdrop.addEventListener('click', function(e){ if (e.target === backdrop) close(mode === 'prompt' ? null : false); });
  document.addEventListener('keydown', function(e){
    if (!backdrop.classList.contains('active')) return;
    if (e.key === 'Escape') { e.preventDefault(); close(mode === 'prompt' ? null : false); }
    if (e.key === 'Enter' && mode !== 'prompt') { e.preventDefault(); close(true); }
  });
  inputEl.addEventListener('keydown', function(e){ if (e.key === 'Enter') { e.preventDefault(); close(inputEl.value); } });

  window.tvConfirm = function(message, opts){ opts = opts || {}; opts.message = message; opts.prompt = false; return openModal(opts); };
  window.tvPrompt = function(message, defaultValue, opts){ opts = opts || {}; opts.message = message; opts.prompt = true; opts.defaultValue = defaultValue || ''; return openModal(opts); };
  window.tvAlert = function(message, opts){ opts = opts || {}; opts.message = message; opts.prompt = false; opts.cancelText = opts.cancelText || ''; return openModal(opts).then(function(){ return true; }); };

  // Auto-bind forms with data-confirm
  document.addEventListener('submit', function(e){
    var f = e.target;
    var msg = f && f.getAttribute ? f.getAttribute('data-confirm') : null;
    if (!msg || f.dataset.confirmed === '1') return;
    e.preventDefault();
    window.tvConfirm(msg, {danger: f.getAttribute('data-danger') === '1', okText: f.getAttribute('data-ok') || 'Confirmar', title: f.getAttribute('data-title') || 'Confirmar acción'}).then(function(ok){
      if (!ok) return;
      f.dataset.confirmed = '1';
      f.submit();
    });
  }, true);

  // Convert legacy onsubmit="return confirm(...)" to data-confirm
  document.querySelectorAll('form[onsubmit*="confirm("]').forEach(function(f){
    var os = f.getAttribute('onsubmit') || '';
    var m = os.match(/confirm\((['"])([\s\S]*?)\1\)/);
    if (m) {
      f.setAttribute('data-confirm', m[2].replace(/\\'/g, "'"));
      if (/eliminar|reinicio|regenerar/i.test(m[2])) f.setAttribute('data-danger','1');
      f.removeAttribute('onsubmit');
    }
  });
})();
