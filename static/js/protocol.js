// Application Protocol — ported from web_ble_epaper/协议.js
const EPD = (() => {
  const CMD = {
    RESET:            0x00,
    SET_EPD_NAME:     0x01,
    REPORT_EPD_INFO:  0x02,
    START_WRITE_DATA: 0x03,
    CURRENT_PACKET:   0x04,
    END_WRITE_DATA:   0x05,
    EPD_CLEAR:        0x06,
    BATTERY_LEVEL:    0x07,
    SET_WIFI:         0x08,
    SET_WORKING_MODE: 0x09,
    SET_CUSTOM_NAME:  0x0A,
    QUERY_PROGRESS:   0x0B,
  };
  const CHUNK_SIZE = 490;
  const SEND_DELAY_MS = 25; // pace between chunks: 0=fast, higher=slower

  async function getDeviceInfo() {
    await BLE.write(new Uint8Array([CMD.REPORT_EPD_INFO]));
    await sleep(300);
    const resp = await BLE.read(5000);
    const str = new TextDecoder().decode(resp);
    return JSON.parse(str);
  }

  async function setWifi(ssid, pwd) {
    const ssidBytes = new TextEncoder().encode(ssid);
    const pwdBytes = new TextEncoder().encode(pwd);
    const buf = new Uint8Array(3 + ssidBytes.length + pwdBytes.length);
    buf[0] = CMD.SET_WIFI;
    buf[1] = ssidBytes.length;
    buf[2] = pwdBytes.length;
    buf.set(ssidBytes, 3);
    buf.set(pwdBytes, 3 + ssidBytes.length);
    await BLE.write(buf);
  }

  async function getIp() {
    await BLE.write(new Uint8Array([CMD.SET_WIFI]));
    await sleep(500);
    const resp = await BLE.read(3000);
    return new TextDecoder().decode(resp).replace(/\0/g, '');
  }

  async function waitForIp(pollMs = 1000, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ip = await getIp();
      if (ip && ip.length > 0 && ip !== '0.0.0.0') return ip;
      await sleep(pollMs);
    }
    return null;
  }

  async function clearScreen(colorIndex) {
    await BLE.write(new Uint8Array([CMD.EPD_CLEAR, colorIndex]));
  }

  async function sendImage(data, onProgress, screen) {
    const totalLen = data.length;
    // screen: 0 = 4c, 1 = 6c
    const scr = screen || 0;
    const header = new Uint8Array(6);
    header[0] = CMD.START_WRITE_DATA;
    header[1] = scr;
    header[2] = (totalLen >> 24) & 0xFF;
    header[3] = (totalLen >> 16) & 0xFF;
    header[4] = (totalLen >> 8) & 0xFF;
    header[5] = totalLen & 0xFF;
    await BLE.write(header);

    const totalPackets = Math.ceil(totalLen / CHUNK_SIZE);
    for (let i = 0; i < totalPackets; i++) {
      const off = i * CHUNK_SIZE;
      const chunk = data.slice(off, off + CHUNK_SIZE);
      const pkt = new Uint8Array(5 + chunk.length);
      pkt[0] = CMD.CURRENT_PACKET;
      pkt[1] = (i >> 24) & 0xFF;
      pkt[2] = (i >> 16) & 0xFF;
      pkt[3] = (i >> 8) & 0xFF;
      pkt[4] = i & 0xFF;
      pkt.set(chunk, 5);
      await BLE.writeFast(pkt);
      if (SEND_DELAY_MS) await sleep(SEND_DELAY_MS);
      if (onProgress) onProgress(Math.round((i + 1) / totalPackets * 100));
    }

    await BLE.write(new Uint8Array([CMD.END_WRITE_DATA]));
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  return { CMD, CHUNK_SIZE, getDeviceInfo, setWifi, getIp, waitForIp, clearScreen, sendImage };
})();
