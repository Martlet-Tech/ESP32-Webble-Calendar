// BLE Transport Layer — ported from web_ble_epaper/蓝牙操作.js
const BLE = (() => {
  const SVC = '000000ff-0000-1000-8000-00805f9b34fb';
  const CHR_CMD = '0000ff05-0000-1000-8000-00805f9b34fb'; // Char E: write commands
  const CHR_RSP = '0000ff04-0000-1000-8000-00805f9b34fb'; // Char D: read responses
  const CHR_STA = '0000ff01-0000-1000-8000-00805f9b34fb'; // Char A: notify status

  let state = {
    device: null, server: null, service: null,
    chCmd: null, chRsp: null, chSta: null,
    connected: false, deviceIp: '',
  };
  let onStatusChange = null;
  let onNotification = null;

  function isSupported() {
    return !!navigator.bluetooth;
  }

  async function connect() {
    if (!isSupported()) { throw new Error('Web Bluetooth not supported'); }
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'YES_EPD' }],
      optionalServices: [SVC],
    });
    device.addEventListener('gattserverdisconnected', () => {
      state.connected = false;
      state.device = null;
      if (onStatusChange) onStatusChange('disconnected');
    });
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(SVC);
    const chCmd = await service.getCharacteristic(CHR_CMD);
    const chRsp = await service.getCharacteristic(CHR_RSP);
    const chSta = await service.getCharacteristic(CHR_STA);
    await chSta.startNotifications();
    chSta.addEventListener('characteristicvaluechanged', (ev) => {
      const val = new Uint8Array(ev.target.value.buffer);
      if (onNotification) onNotification(val);
    });
    state = { device, server, service, chCmd, chRsp, chSta, connected: true, deviceIp: '' };
    setTimeout(() => { if (onStatusChange) onStatusChange('connected'); }, 100);
    return true;
  }

  async function write(data) {
    if (!state.chCmd) throw new Error('Not connected');
    await state.chCmd.writeValue(data);
  }

  /** Write without response — faster for bulk data, no ACK round-trip */
  async function writeFast(data) {
    if (!state.chCmd) throw new Error('Not connected');
    await state.chCmd.writeValueWithoutResponse(data);
  }

  async function read(timeoutMs = 5000) {
    if (!state.chRsp) throw new Error('Not connected');
    const val = await state.chRsp.readValue();
    return new Uint8Array(val.buffer);
  }

  function disconnect() {
    if (state.device && state.device.gatt) state.device.gatt.disconnect();
    state.connected = false;
  }

  function setCallbacks(cbs) {
    if (cbs.onStatusChange) onStatusChange = cbs.onStatusChange;
    if (cbs.onNotification) onNotification = cbs.onNotification;
  }

  return { isSupported, connect, write, writeFast, read, disconnect, setCallbacks, get state() { return state; } };
})();
