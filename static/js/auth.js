// Demo auth — localStorage only, no real backend
const Auth = {
  login(username) {
    if (!username.trim()) return false;
    localStorage.setItem('epd_user', username.trim());
    window.location.href = 'dashboard.html';
    return true;
  },
  logout() {
    localStorage.removeItem('epd_user');
    window.location.href = 'login.html';
  },
  getUser() {
    return localStorage.getItem('epd_user') || '';
  },
  isLoggedIn() {
    return !!localStorage.getItem('epd_user');
  },
  require() {
    if (!this.isLoggedIn()) window.location.href = 'login.html';
  },
};

function doLogin() {
  const el = document.getElementById('username');
  const flash = document.getElementById('flash');
  const name = el ? el.value.trim() : '';
  if (!name) {
    if (flash) { flash.textContent = '请输入用户名'; flash.classList.remove('hidden'); }
    return false;
  }
  return Auth.login(name), false;
}

function doRegister() {
  return doLogin(); // same logic for demo
}
