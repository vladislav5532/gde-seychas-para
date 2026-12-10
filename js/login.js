document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;

    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        if (res.ok) {
            window.location.href = 'index.html';
        } else {
            const data = await res.json();
            alert(data.detail || 'Ошибка входа');
        }
    } catch (err) {
        console.error('Ошибка:', err);
        alert('Сервер недоступен. Проверьте, запущен ли PHP-сервер.');
    }
});
