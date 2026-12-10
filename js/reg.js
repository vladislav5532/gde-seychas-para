const registrationForm = document.getElementById('reg-form');
const registrationGroup = createGroupPicker(registrationForm.querySelector('.group-picker'), {
    acceptExactInput: true
});

async function loadRegistrationGroups() {
    try {
        const response = await fetch('/api/groups');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const groups = await response.json();
        if (!Array.isArray(groups)) throw new Error('Ожидался список групп');
        registrationGroup.setOptions(groups.map(group => ({ value: group, label: group })));
        registrationForm.querySelector('[type="submit"]').disabled = !groups.length;
    } catch (error) {
        console.error('Не удалось загрузить группы', error);
        registrationGroup.setOptions([], 'Ошибка загрузки групп');
    }
}

loadRegistrationGroups();

registrationForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const group_name = registrationGroup.value;

    try {
        const res = await fetch('/api/register', {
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
