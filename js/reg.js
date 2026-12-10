document.addEventListener('DOMContentLoaded', async () => {
    const search = document.getElementById('group-search');
    const groupValue = document.getElementById('group_name');
    const picker = search.closest('.group-picker');
    const popup = picker.querySelector('.group-picker-popup');
    const list = document.getElementById('group-options');
    const status = picker.querySelector('.group-picker-status');
    let groups;

    try {
        const res = await fetch('http://localhost:8000/api/groups');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        groups = await res.json();
        if (!Array.isArray(groups)) throw new Error('Ожидался список групп');
    } catch (e) {
        console.error("Не удалось загрузить группы", e);
        search.placeholder = 'Ошибка загрузки групп';
        return;
    }

    if (!groups.length) {
        search.placeholder = 'Нет доступных групп';
        return;
    }

    const normalize = value => value.trim().toLowerCase();
    const groupsByName = new Map(groups.map(group => [normalize(group), group]));
    let matches = [];
    let activeIndex = -1;

    function setActive(index) {
        list.children[activeIndex]?.removeAttribute('data-active');
        activeIndex = index;
        const option = list.children[index];
        if (option) {
            option.setAttribute('data-active', '');
            search.setAttribute('aria-activedescendant', option.id);
            option.scrollIntoView({ block: 'nearest' });
        } else {
            search.removeAttribute('aria-activedescendant');
        }
    }

    function closeGroups() {
        popup.hidden = true;
        search.setAttribute('aria-expanded', 'false');
        setActive(-1);
    }

    function showGroups(query) {
        setActive(-1);
        matches = groups.filter(group => normalize(group).includes(query));
        list.replaceChildren(...matches.map((group, index) => {
            const option = document.createElement('li');
            option.id = `group-option-${index}`;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', String(group === groupValue.value));
            option.dataset.index = index;
            option.textContent = group;
            return option;
        }));
        popup.hidden = false;
        search.setAttribute('aria-expanded', 'true');
        status.hidden = matches.length > 0;
        status.textContent = matches.length ? '' : 'Группы не найдены';
        list.scrollTop = 0;
    }

    function openGroups() {
        if (!popup.hidden) return;
        showGroups(groupValue.value ? '' : normalize(search.value));
        if (groupValue.value) search.select();
    }

    function selectGroup(group) {
        search.value = group;
        groupValue.value = group;
        search.setCustomValidity('');
        closeGroups();
    }

    search.placeholder = 'Выберите группу';
    search.disabled = false;
    search.form.querySelector('[type="submit"]').disabled = false;
    search.addEventListener('focus', openGroups);
    search.addEventListener('click', openGroups);
    search.addEventListener('input', () => {
        const query = normalize(search.value);
        groupValue.value = groupsByName.get(query) ?? '';
        search.setCustomValidity(query && !groupValue.value ? 'Выберите группу из списка' : '');
        showGroups(query);
    });

    search.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape' && !popup.hidden) {
            event.preventDefault();
            closeGroups();
        } else if (event.key === 'Enter' && !popup.hidden && activeIndex >= 0) {
            event.preventDefault();
            selectGroup(matches[activeIndex]);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openGroups();
            if (!matches.length) return;
            const nextIndex = event.key === 'ArrowDown'
                ? (activeIndex + 1) % matches.length
                : (activeIndex <= 0 ? matches.length - 1 : activeIndex - 1);
            setActive(nextIndex);
        }
    });

    list.addEventListener('mousedown', event => {
        if (event.target.closest('[role="option"]')) event.preventDefault();
    });
    list.addEventListener('click', event => {
        const option = event.target.closest('[role="option"]');
        if (option) selectGroup(matches[option.dataset.index]);
    });
    picker.addEventListener('focusout', event => {
        if (event.relatedTarget && !picker.contains(event.relatedTarget)) closeGroups();
    });
    document.addEventListener('pointerdown', event => {
        if (!picker.contains(event.target)) closeGroups();
    });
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
