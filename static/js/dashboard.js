// Dashboard logic — two-screen image workflow with BLE-only send
(() => {
  // ---- LUT loading and application ----
  let LUT_DATA = null;
  let useLut = true;

  async function loadLUT() {
    try {
      const res = await fetch('lut/Spectra6_Render_LUT_Default_v2.bin');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      LUT_DATA = await res.arrayBuffer();
    } catch (e) {
      console.warn('LUT load failed:', e.message);
    }
  }

  function applyLut(data) {
    const out = new Uint8Array(data); // mutable copy
    if (!useLut || !LUT_DATA) return out;
    const gLut = new Uint8Array(LUT_DATA, 0x12); // skip 18-byte header
    for (let i = 0; i < out.length; i += 4) {
      const r = out[i], g = out[i + 1], b = out[i + 2];
      const idx = ((b >> 2) + ((g & 0xFC) << 4) + ((r & 0xFC) << 10)) * 3;
      out[i]     = gLut[idx + 2]; // R
      out[i + 1] = gLut[idx + 1]; // G
      out[i + 2] = gLut[idx + 0]; // B
    }
    return out;
  }

  window.toggleLut = (id) => {
    useLut = document.getElementById('useLut' + id[0]).checked;
  };

  const screens = {
    '4c': { name: '4c', w: 240, h: 416, palette: [
      [0,0,0], [255,255,255], [255,255,0], [255,0,0]
    ], colorNames: ['black','white','yellow','red'], bpp: 2 },
    '6c': { name: '6c', w: 400, h: 600, palette: [
      [0,0,0], [255,255,255], [255,255,0], [255,0,0], [0,0,255], [0,255,0]
    ], colorNames: ['black','white','yellow','red','blue','green'], bpp: 4 },
  };

  const state = {};
  for (const k of ['4c','6c']) {
    state[k] = {
      img: null, imgData: null, texts: [],
      cropX: 0, cropY: 0, cropScale: 1, rotation: 0, flipH: false, flipV: false,
      cropper: null, calendarMode: k === '4c', calPacked: null,
    };
  }

  let activeScreen = '4c';
  let textIdCounter = 0;

  // ---- Tab switching ----
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
      activeScreen = btn.dataset.tab === 'screen4' ? '4c' : '6c';
    });
  });

  // ---- BLE connection ----
  window.BLE = BLE;
  window.EPD = EPD;

  BLE.setCallbacks({
    onStatusChange: (s) => {
      const el = document.getElementById('connStatus');
      el.textContent = s === 'connected' ? '已连接' : '未连接';
    },
  });

  // ---- Image loading ----
  window.loadImage = (ev, id) => {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        state[id].img = img;
        initCropper(id);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  function initCropper(id) {
    const s = screens[id];
    const st = state[id];
    const prefix = id[0];
    const imgEl = document.getElementById('cropperImage' + prefix);
    const placeholder = document.getElementById('placeholder' + prefix);

    // Destroy previous cropper instance
    if (st.cropper) {
      st.cropper.destroy();
      st.cropper = null;
    }

    // Show the crop/text/send sections
    document.getElementById('cropSection' + prefix).style.display = 'block';
    document.getElementById('textSection' + prefix).style.display = 'block';
    document.getElementById('sendSection' + prefix).style.display = 'block';

    // Hide placeholder, set image src, show image
    placeholder.style.display = 'none';
    imgEl.src = st.img.src;
    imgEl.style.display = 'block';

    st.cropper = new Cropper(imgEl, {
      viewMode: 1,
      dragMode: 'move',
      aspectRatio: st.calendarMode ? s.h / s.w : s.w / s.h,
      autoCropArea: 0.9,
      movable: true,
      zoomable: true,
      rotatable: true,
      scalable: true,
      cropBoxMovable: false,
      cropBoxResizable: false,
      guides: true,
      center: true,
      highlight: true,
      background: true,
    });
  }

  window.rotateCw = (id) => {
    const st = state[id];
    if (st.cropper) st.cropper.rotate(90);
  };
  window.flipH = (id) => {
    const st = state[id];
    if (!st.cropper) return;
    const data = st.cropper.getData();
    st.cropper.scaleX(data.scaleX === -1 ? 1 : -1);
  };
  window.flipV = (id) => {
    const st = state[id];
    if (!st.cropper) return;
    const data = st.cropper.getData();
    st.cropper.scaleY(data.scaleY === -1 ? 1 : -1);
  };

  // ---- Calendar mode toggle ----
  window.toggleCalendarMode = (id) => {
    const st = state[id];
    st.calendarMode = !st.calendarMode;
    document.getElementById('calendarToggle' + id[0]).classList.toggle('on', st.calendarMode);

    const imgSec = document.getElementById('imageSection' + id[0]);
    const cropSec = document.getElementById('cropSection' + id[0]);
    const textSec = document.getElementById('textSection' + id[0]);
    const sendSec = document.getElementById('sendSection' + id[0]);

    if (st.calendarMode) {
      // Calendar mode: hide image pipeline, show send section
      imgSec.style.display = 'none';
      cropSec.style.display = 'none';
      textSec.style.display = 'none';
      sendSec.style.display = 'block';
      if (st.cropper) { st.cropper.destroy(); st.cropper = null; }
      updateCalendar(id);
    } else {
      // Normal mode: restore based on image state
      imgSec.style.display = 'block';
      if (st.img) {
        initCropper(id);
      } else {
        cropSec.style.display = 'none';
        textSec.style.display = 'none';
        sendSec.style.display = 'none';
      }
    }
  };

  // ---- Text overlay ----
  window.addText = (id) => {
    const prefix = id[0];
    const input = document.getElementById('textInput' + prefix);
    const sizeEl = document.getElementById('textSize' + prefix);
    const colorEl = document.getElementById('textColor' + prefix);
    const text = input.value.trim();
    if (!text) return;
    state[id].texts.push({
      id: ++textIdCounter, text, size: parseInt(sizeEl.value) || 24,
      color: colorEl.value, x: 0.1, y: 0.1,
    });
    input.value = '';
    renderTextList(id);
  };

  function renderTextList(id) {
    const container = document.getElementById('textItems' + id[0]);
    container.innerHTML = '';
    state[id].texts.forEach((t, i) => {
      const div = document.createElement('div');
      div.className = 'text-item';
      div.innerHTML = `<span>${t.text}</span>
        <button class="btn-tiny" onclick="removeText('${id}',${i})">✕</button>`;
      container.appendChild(div);
    });
  }

  window.removeText = (id, idx) => {
    state[id].texts.splice(idx, 1);
    renderTextList(id);
  };

  // ---- Quantization ----
  function colorDist(c1, c2) {
    const dr = c1[0] - c2[0], dg = c1[1] - c2[1], db = c1[2] - c2[2];
    return dr * dr + dg * dg + db * db;
  }

  function nearestPalette(r, g, b, palette) {
    let best = 0, bestDist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const d = colorDist([r, g, b], palette[i]);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return [best, palette[best]];
  }

  function quantizeWithDither(imgData, palette, w, h) {
    const d = new Uint8Array(imgData); // copy
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const oldR = d[idx], oldG = d[idx + 1], oldB = d[idx + 2];
        const [pi, pc] = nearestPalette(oldR, oldG, oldB, palette);
        out[y * w + x] = pi;
        const er = oldR - pc[0], eg = oldG - pc[1], eb = oldB - pc[2];
        // Floyd-Steinberg dithering
        function addErr(dx, dy, weight) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
          const ni = (ny * w + nx) * 4;
          d[ni]     = Math.max(0, Math.min(255, d[ni]     + er * weight));
          d[ni + 1] = Math.max(0, Math.min(255, d[ni + 1] + eg * weight));
          d[ni + 2] = Math.max(0, Math.min(255, d[ni + 2] + eb * weight));
        }
        addErr(1, 0, 7 / 16);
        addErr(-1, 1, 3 / 16);
        addErr(0, 1, 5 / 16);
        addErr(1, 1, 1 / 16);
      }
    }
    return out;
  }

  // Direct nearest-palette mapping, no dithering (for calendar / pure palette art)
  function quantizeDirect(imgData, palette, w, h) {
    const out = new Uint8Array(w * h);
    for (let i = 0; i < imgData.length; i += 4) {
      out[i / 4] = nearestPalette(imgData[i], imgData[i + 1], imgData[i + 2], palette)[0];
    }
    return out;
  }

  function packPixels4c(indexBuf) {
    const out = new Uint8Array(Math.ceil(indexBuf.length / 4));
    for (let i = 0; i < indexBuf.length; i += 4) {
      let byte = 0;
      for (let j = 0; j < 4; j++) {
        byte <<= 2;
        if (i + j < indexBuf.length) byte |= indexBuf[i + j] & 3;
      }
      out[i / 4] = byte;
    }
    return out;
  }

  function packPixels6c(indexBuf) {
    const out = new Uint8Array(Math.ceil(indexBuf.length / 2));
    for (let i = 0; i < indexBuf.length; i += 2) {
      let hi = indexBuf[i];
      let lo = i + 1 < indexBuf.length ? indexBuf[i + 1] : 0;
      // remap: index >= 4 -> index + 1
      if (hi >= 4) hi++;
      if (lo >= 4) lo++;
      out[i / 2] = (hi << 4) | lo;
    }
    return out;
  }

  // ---- Main send function (BLE-only) ----
  window.quantizeAndSend = async (id) => {
    const s = screens[id];
    const st = state[id];
    const prefix = id[0];

    // Render at native resolution from cropped image
    const nativeCanvas = document.createElement('canvas');
    nativeCanvas.width = s.w;
    nativeCanvas.height = s.h;
    const ctx = nativeCanvas.getContext('2d');
    if (st.cropper) {
      // calendarMode: crop at landscape dimensions then rotate 90° CCW to native portrait
      const cropW = st.calendarMode ? s.h : s.w;
      const cropH = st.calendarMode ? s.w : s.h;
      const cropped = st.cropper.getCroppedCanvas({
        width: cropW,
        height: cropH,
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
      });
      if (cropped) {
        let src = cropped;
        if (st.calendarMode) {
          const rot = document.createElement('canvas');
          rot.width = s.w;
          rot.height = s.h;
          const rctx = rot.getContext('2d');
          rctx.translate(0, s.h);
          rctx.rotate(-Math.PI / 2);
          rctx.drawImage(cropped, 0, 0);
          src = rot;
        }
        ctx.drawImage(src, 0, 0);
      }
    }
    // Apply text
    st.texts.forEach(t => {
      ctx.font = `${t.size}px sans-serif`;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x * s.w, t.y * s.h + t.size);
    });

    const imgData = ctx.getImageData(0, 0, s.w, s.h).data;

    // Apply LUT color correction then quantize with dither
    const indexBuf = quantizeWithDither(applyLut(imgData), s.palette, s.w, s.h);

    // Pack
    let packed;
    if (id === '4c') {
      packed = packPixels4c(indexBuf);
    } else {
      packed = packPixels6c(indexBuf);
    }

    // Show preview
    const preview = document.getElementById('preview' + prefix);
    const pCtx = preview.getContext('2d');
    preview.width = s.w;
    preview.height = s.h;
    const pImgData = pCtx.createImageData(s.w, s.h);
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const idx = y * s.w + x;
        const pi = indexBuf[idx];
        const c = s.palette[pi] || [0, 0, 0];
        const pIdx = idx * 4;
        pImgData.data[pIdx] = c[0];
        pImgData.data[pIdx + 1] = c[1];
        pImgData.data[pIdx + 2] = c[2];
        pImgData.data[pIdx + 3] = 255;
      }
    }
    pCtx.putImageData(pImgData, 0, 0);

    // Send via BLE
    if (!BLE.state.connected) {
      alert('请先连接设备');
      return;
    }
    const prog = document.getElementById('progress' + prefix);
    prog.classList.remove('hidden');
    const t0 = performance.now();
    try {
      const bleScreen = id === '6c' ? 1 : 0;
      await EPD.sendImage(packed, (pct) => {
        prog.innerHTML = `<div class="bar" style="width:${pct}%"></div><span>${pct}%</span>`;
      }, bleScreen);
      const secs = (performance.now() - t0) / 1000;
      const kb = packed.length / 1024;
      const kbps = kb / Math.max(secs, 0.001);
      prog.innerHTML = `<div class="bar" style="width:100%"></div><span>发送成功! (${kb.toFixed(1)}KB / ${secs.toFixed(1)}秒 / ${kbps.toFixed(1)}KB/s)</span>`;
    } catch (e) {
      prog.innerHTML = '<span>发送失败: ' + e.message + '</span>';
    }
  };

  // ---- Calendar rendering ----
  function renderCalendar(canvas, year, month) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const RED = [255,0,0], WHITE = [255,255,255], BLACK = [0,0,0], YELLOW = [255,255,0];

    function css(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; }
    function pad(n) { return String(n).padStart(2,'0'); }
    function fmtDate(d) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }

    const titleH = 42, headH = 26;
    const rowH = (h - titleH - headH) / 5;
    const colW = w / 7;
    const en = ['January','February','March','April','May','June','July','August','September','October','November','December'];

    // white background
    ctx.fillStyle = css(WHITE);
    ctx.fillRect(0, 0, w, h);

    // title bar: red bg, white text with oversized month number
    ctx.fillStyle = css(RED);
    ctx.fillRect(0, 0, w, titleH);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = css(WHITE);

    const bigFont = 'bold 44px sans-serif';
    const smFont = 'bold 18px sans-serif';
    ctx.font = smFont;
    const preW = ctx.measureText(`${year}年`).width;
    ctx.font = bigFont;
    const midW = ctx.measureText(String(month)).width;
    ctx.font = smFont;
    const sufW = ctx.measureText(`月 · ${en[month-1]}`).width;

    const total = preW + midW + sufW;
    const left = (w - total) / 2;

    ctx.font = smFont;
    ctx.textAlign = 'left';
    ctx.fillText(`${year}年`, left, titleH/2);
    ctx.font = bigFont;
    ctx.fillText(String(month), left + preW, titleH/2 + 4);
    ctx.font = smFont;
    ctx.fillText(`月 · ${en[month-1]}`, left + preW + midW, titleH/2);

    // week header
    const days = ['一','二','三','四','五','六','日'];
    ctx.font = '14px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i === 6 ? css(RED) : css(BLACK);
      ctx.fillText(days[i], i * colW + colW/2, titleH + headH/2);
    }

    // holiday lookup
    const holidayData = typeof WHOLE_NATION_HOLIDAYS !== 'undefined' ? WHOLE_NATION_HOLIDAYS[year] : null;
    const workdaySet = new Set(holidayData?.workdays || []);
    const holidaySet = new Set();
    if (holidayData) {
      for (const ev of holidayData.events) {
        let d = new Date(ev.start);
        const end = new Date(ev.end);
        while (d <= end) { holidaySet.add(fmtDate(d)); d.setDate(d.getDate()+1); }
      }
    }

    // date grid
    const firstDay = new Date(year, month-1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const startCol = (firstDay.getDay() + 6) % 7; // Mon=0 … Sun=6

    ctx.font = 'bold 16px sans-serif';
    for (let day = 1; day <= daysInMonth; day++) {
      const offset = day - 1 + startCol;
      const row = Math.floor(offset / 7);
      const col = offset % 7;
      const cx = col * colW, cy = titleH + headH + row * rowH;
      const ds = fmtDate(new Date(year, month-1, day));
      const isSun = col === 6;
      const isHol = holidaySet.has(ds);
      const isWork = workdaySet.has(ds);

      if (isHol) {
        ctx.fillStyle = css(YELLOW);
        ctx.beginPath();
        ctx.roundRect(cx + 3, cy + 2, colW - 6, rowH - 4, 4);
        ctx.fill();
        ctx.fillStyle = css(BLACK);
      } else if (isSun && !isWork) {
        ctx.fillStyle = css(RED);
      } else {
        ctx.fillStyle = css(BLACK);
      }
      ctx.fillText(String(day), cx + colW/2, cy + rowH/2);
    }
  }

  // ---- Calendar render & send (separate preview vs send) ----
  function updateCalendar(id) {
    const s = screens[id];
    const st = state[id];
    const prefix = id[0];

    const year = parseInt(document.getElementById('calYear' + prefix).value);
    const month = parseInt(document.getElementById('calMonth' + prefix).value);

    // render at landscape dimensions (416x240)
    const calCanvas = document.createElement('canvas');
    calCanvas.width = s.h;
    calCanvas.height = s.w;
    renderCalendar(calCanvas, year, month);

    // show landscape preview
    const preview = document.getElementById('preview' + prefix);
    const pCtx = preview.getContext('2d');
    preview.width = s.h;
    preview.height = s.w;
    pCtx.drawImage(calCanvas, 0, 0);

    // rotate 90° CCW to native portrait with NO smoothing
    const nativeCanvas = document.createElement('canvas');
    nativeCanvas.width = s.w;
    nativeCanvas.height = s.h;
    const nctx = nativeCanvas.getContext('2d');
    nctx.imageSmoothingEnabled = false;
    nctx.translate(0, s.h);
    nctx.rotate(-Math.PI / 2);
    nctx.drawImage(calCanvas, 0, 0);

    // quantize without dither and cache for send
    const imgData = nctx.getImageData(0, 0, s.w, s.h).data;
    const indexBuf = quantizeDirect(applyLut(imgData), s.palette, s.w, s.h);
    st.calPacked = packPixels4c(indexBuf);
  }

  window.changeCalendarMonth = (id) => { updateCalendar(id); };

  window.sendCalendar = async (id) => {
    const st = state[id];
    const prefix = id[0];

    if (!st.calPacked) { alert('请等待日历生成完成'); return; }
    if (!BLE.state.connected) { alert('请先连接设备'); return; }

    const prog = document.getElementById('progress' + prefix);
    prog.classList.remove('hidden');
    const t0 = performance.now();
    try {
      await EPD.sendImage(st.calPacked, (pct) => {
        prog.innerHTML = `<div class="bar" style="width:${pct}%"></div><span>${pct}%</span>`;
      }, 0);
      const secs = (performance.now() - t0) / 1000;
      const kb = st.calPacked.length / 1024;
      const kbps = kb / Math.max(secs, 0.001);
      prog.innerHTML = `<div class="bar" style="width:100%"></div><span>发送成功! (${kb.toFixed(1)}KB / ${secs.toFixed(1)}秒 / ${kbps.toFixed(1)}KB/s)</span>`;
    } catch (e) {
      prog.innerHTML = '<span>发送失败: ' + e.message + '</span>';
    }
  };

  // Init calendar mode toggle UI
  document.getElementById('calendarToggle4').classList.toggle('on', state['4c'].calendarMode);
  document.getElementById('calendarToggle6').classList.toggle('on', state['6c'].calendarMode);

  // Populate year selector and set current month
  {
    const now = new Date();
    const yearEl = document.getElementById('calYear4');
    const curYear = now.getFullYear();
    for (let y = curYear - 2; y <= curYear + 3; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y + '年';
      if (y === curYear) opt.selected = true;
      yearEl.appendChild(opt);
    }
    document.getElementById('calMonth4').value = now.getMonth() + 1;
  }

  // Load LUT on startup
  loadLUT();

  // Apply initial calendar mode visibility (4c defaults to on)
  if (state['4c'].calendarMode) {
    document.getElementById('imageSection4').style.display = 'none';
    document.getElementById('cropSection4').style.display = 'none';
    document.getElementById('textSection4').style.display = 'none';
    document.getElementById('sendSection4').style.display = 'block';
    updateCalendar('4c');
  }

  // Re-expose state for debug
  window.__state = state;
})();
