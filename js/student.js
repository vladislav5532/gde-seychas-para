document.addEventListener('DOMContentLoaded', async () => {
    const login = document.getElementById('auth-btn');
    login.onclick = () => { location.href = 'login.html'; };
    login.title = 'Войти';
    login.setAttribute('aria-label', 'Войти');
    login.classList.remove('logged-in');

    const cabinet = document.createElement('button');
    cabinet.type = 'button';
    cabinet.className = 'icon-btn hidden';
    cabinet.textContent = 'Личный кабинет';
    login.after(cabinet);

    const dialog = document.createElement('dialog');
    dialog.className = 'student-dialog';
    dialog.setAttribute('aria-labelledby', 'student-title');
    dialog.innerHTML = `
        <div class="student-header">
            <h2 id="student-title">Личный кабинет</h2>
            <form method="dialog">
                <button class="icon-btn" aria-label="Закрыть">×</button>
            </form>
        </div>
        <p class="student-status" role="status"></p>
        <dl class="student-details"></dl>
        <button type="button" class="icon-btn student-schedule" disabled>
    Расписание моей группы
</button>
        <h3>Оценки</h3>
        <ul class="student-grades"></ul>
        <h3>Пропуски</h3>
        <ul class="student-absences"></ul>
        <button type="button" class="icon-btn student-logout">Выйти из аккаунта</button>
    `;
    document.body.append(dialog);

    const status = dialog.querySelector('.student-status');
    const details = dialog.querySelector('.student-details');
    const grades = dialog.querySelector('.student-grades');
    const absences = dialog.querySelector('.student-absences');

    function renderRecords(list, records, keys) {
        if (!records.length) {
            const item = document.createElement('li');
            item.textContent = 'Данные ещё не загружены.';
            list.append(item);
            return;
        }

        for (const record of records) {
            const item = document.createElement('li');
            item.textContent = keys.map(key => record[key])
                .filter(value => value != null && value !== '')
                .join(' · ');
            list.append(item);
        }
    }

    cabinet.onclick = async () => {
        status.textContent = 'Загрузка…';
        const scheduleButton = dialog.querySelector('.student-schedule');
scheduleButton.disabled = true;
        details.replaceChildren();
        grades.replaceChildren();
        absences.replaceChildren();
        dialog.showModal();

        try {
            const response = await fetch('/api/student', { cache: 'no-store' });
            if (response.status === 401) {
                location.href = 'login.html';
                return;
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const student = await response.json();
            scheduleButton.disabled = !student.group_name?.trim();

scheduleButton.onclick = async () => {
    scheduleButton.disabled = true;
    status.textContent = '';

    try {
        await window.openMyGroupSchedule(student);
        dialog.close();

        const heading = document.getElementById('schedule-title');
        heading.tabIndex = -1;
        heading.focus();
    } catch (error) {
        status.textContent = error.message || 'Не удалось открыть расписание группы.';
    } finally {
        scheduleButton.disabled = false;
    }
};

            const fields = [
                ['ФИО', student.full_name],
                ['Email', student.email],
                ['Факультет', student.faculty],
                ['Группа', student.group_name],
                ['Курс', student.course],
            ];

            for (const [label, value] of fields) {
                const term = document.createElement('dt');
                const description = document.createElement('dd');
                term.textContent = label;
                description.textContent = value ?? 'Не указано';
                details.append(term, description);
            }

            renderRecords(grades, student.grades, ['date', 'subject', 'grade']);
            renderRecords(absences, student.absences, ['date', 'subject', 'reason']);
            status.textContent = '';
        } catch {
            status.textContent = 'Не удалось загрузить кабинет.';
        }
    };

    dialog.querySelector('.student-logout').onclick = async () => {
        try {
            const response = await fetch('/api/logout', { method: 'POST' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            localStorage.removeItem('user');
            localStorage.removeItem('isLoggedIn');
            location.href = 'index.html';
        } catch {
            status.textContent = 'Не удалось выйти. Попробуй ещё раз.';
        }
    };

    try {
        const response = await fetch('/api/session', { cache: 'no-store' });
        if (response.ok && (await response.json()).loggedIn) {
            login.classList.add('hidden');
            cabinet.classList.remove('hidden');
        }
    } catch (error) {
        console.warn('Сессия недоступна:', error);
    }
});