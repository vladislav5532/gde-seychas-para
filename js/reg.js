document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('http://localhost:8000/api/groups');
        const groups = await res.json();
        const select = document.getElementById('group_name');
        
        select.innerHTML = '<option value="" disabled selected>Выберите группу</option>';
        
        groups.forEach(group => {
            const option = document.createElement('option');
            option.value = group;
            option.textContent = group;
            select.appendChild(option);
        });
    } catch (e) {
        console.error("Не удалось загрузить группы", e);
        document.getElementById('group_name').innerHTML = '<option value="" disabled selected>Ошибка загрузки групп</option>';
    }
});

document.getElementById('reg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const group_name = document.getElementById('group_name').value;

    try {
        const res = await fetch('http://localhost:8000/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, group_name })
        });
        
        const data = await res.json();
        if (res.ok) {
            localStorage.setItem('user', JSON.stringify(data));
            localStorage.setItem('isLoggedIn', 'true');
            window.location.href = 'index.html'; 
        } else {
            alert(data.detail || 'Ошибка регистрации');
        }
    } catch (err) {
        console.error('Ошибка:', err);
        alert('Сервер недоступен');
    }
});