// Dashboard logic — two-screen image workflow with BLE-only send
(() => {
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
      cropper: null, calendarMode: k === '4c',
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
    if (st.cropper && st.img) initCropper(id);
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

    // Quantize with dither
    const indexBuf = quantizeWithDither(imgData, s.palette, s.w, s.h);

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
    try {
      const bleScreen = id === '6c' ? 1 : 0;
      await EPD.sendImage(packed, (pct) => {
        prog.innerHTML = `<div class="bar" style="width:${pct}%"></div><span>${pct}%</span>`;
      }, bleScreen);
      prog.innerHTML = '<div class="bar" style="width:100%"></div><span>发送成功!</span>';
    } catch (e) {
      prog.innerHTML = '<span>发送失败: ' + e.message + '</span>';
    }
  };

  // Init calendar mode toggle UI
  document.getElementById('calendarToggle4').classList.toggle('on', state['4c'].calendarMode);
  document.getElementById('calendarToggle6').classList.toggle('on', state['6c'].calendarMode);

  // Re-expose state for debug
  window.__state = state;
})();
