const form = document.querySelector('#login-form');
const statusText = document.querySelector('#login-status');

async function postLogin(username, password) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await response.json();
  if (!response.ok || data.ok === false) {
    throw new Error(data.message || `HTTP ${response.status}`);
  }
  return data;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  statusText.textContent = '登录中...';
  try {
    await postLogin(
      document.querySelector('#login-username').value.trim(),
      document.querySelector('#login-password').value
    );
    statusText.textContent = '登录成功，正在进入后台。';
    location.href = '/';
  } catch (error) {
    statusText.textContent = `登录失败：${error.message}`;
  }
});
