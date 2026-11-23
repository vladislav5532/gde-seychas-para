let scheduleData = [];
let currentMode = 'student'; 
let selectedRoomName = null; 
let isLoading = true;
let currentUser = null;

document.addEventListener('DOMContentLoaded', () => {
    const authBtn = document.getElementById('auth-btn');
    const userStr = localStorage.getItem('user');        
    const isLoggedIn = localStorage.getItem('isLoggedIn'); 

    if (userStr && isLoggedIn === 'true') {
        try {
            currentUser = JSON.parse(userStr);
            if (authBtn) {
                authBtn.title = `Выйти (${currentUser.group_name})`;
                authBtn.classList.add('logged-in');
            }
        } catch (e) {
            console.error("Ошибка парсинга user из localStorage", e);
        }
    } 
    else if (userStr && isLoggedIn === 'false') {
        try {
            if (authBtn) {
                authBtn.title = `Войти как ${JSON.parse(userStr).group_name}`;
                authBtn.classList.remove('logged-in');
            }
        } catch (e) {}
    }

    if (authBtn) {
        authBtn.addEventListener('click', () => {
            if (currentUser) {
                localStorage.setItem('isLoggedIn', 'false');
                window.location.reload();
            } else if (userStr) {
                localStorage.setItem('isLoggedIn', 'true');
                window.location.reload();
            } else {
                window.location.href = 'login.html';
            }
        });
    }

    const navHome = document.getElementById('nav-home');
    const navMap = document.getElementById('nav-map');
    const homeView = document.getElementById('home-view');
    const roomsView = document.getElementById('rooms-view');
    const scheduleView = document.getElementById('schedule-view');
    const mapView = document.getElementById('map-view');
    const scheduleTitle = document.getElementById('schedule-title');
    const btnBackSchedule = document.getElementById('btn-back-schedule');
    const weekIndicator = document.getElementById('week-indicator');

    function hideAllViews() {
        if (homeView) homeView.classList.add('hidden');
        if (roomsView) roomsView.classList.add('hidden');
        if (scheduleView) scheduleView.classList.add('hidden');
        if (mapView) mapView.classList.add('hidden');
    }

    const goHome = () => {
        hideAllViews();
        if (homeView) homeView.classList.remove('hidden');
        if (navHome) navHome.classList.add('active-icon');
        if (navMap) {
            navMap.classList.remove('active-icon');
            navMap.classList.add('hidden');
        }
    };

    if (navHome) navHome.addEventListener('click', goHome);
    const btnBackRooms = document.getElementById('btn-back-rooms');
    if (btnBackRooms) btnBackRooms.addEventListener('click', goHome);

    if (navMap) {
        navMap.addEventListener('click', () => {
            hideAllViews();
            if (mapView) mapView.classList.remove('hidden');
            navMap.classList.add('active-icon');
            if (navHome) navHome.classList.remove('active-icon');
        });
    }

    const mainBuilding = document.getElementById('main-building');
    if (mainBuilding) {
        mainBuilding.addEventListener('click', () => {
            hideAllViews();
            if (navMap) navMap.classList.remove('hidden');

            if (currentUser) {
                currentMode = 'student';
                if (scheduleTitle) scheduleTitle.textContent = `Расписание — ${currentUser.group_name}`;
                if (btnBackSchedule) btnBackSchedule.innerHTML = `Назад к корпусам`;
                if (scheduleView) scheduleView.classList.remove('hidden');
                renderSchedule(1);
            } else {
                if (roomsView) roomsView.classList.remove('hidden');
                renderRooms(); 
            }
        });
    }

    if (btnBackSchedule) {
        btnBackSchedule.addEventListener('click', () => {
            if (currentMode === 'student') {
                goHome();
            } else {
                hideAllViews();
                if (roomsView) roomsView.classList.remove('hidden');
            }
        });
    }

    async function loadData() {
        isLoading = true;
        try {
            const resSchedule = await fetch('http://localhost:8000/api/schedule');
            if (!resSchedule.ok) throw new Error("Ошибка сервера");
            scheduleData = await resSchedule.json();
            isLoading = false;
            
            updateDayButtons();

            if (scheduleView && !scheduleView.classList.contains('hidden')) {
                const activeDayBtn = document.querySelector('.day-btn.active');
                const day = activeDayBtn ? parseInt(activeDayBtn.getAttribute('data-day')) : 1;
                renderSchedule(day);
            }
            if (roomsView && !roomsView.classList.contains('hidden')) {
                renderRooms();
            }
        } catch (error) {
            console.error('Ошибка загрузки:', error);
            isLoading = false;
            const container = document.getElementById('schedule-container');
            if (container) {
                container.innerHTML = '<p style="color: red;">Ошибка: не удалось загрузить данные с сервера.</p>';
            }
        }
    }
    loadData();

    function updateDayButtons() {
        const dayNames = {1: 'Пн', 2: 'Вт', 3: 'Ср', 4: 'Чт', 5: 'Пт', 6: 'Сб'};
        const dayButtons = document.querySelectorAll('.day-btn');
        let firstDate = "", lastDate = "";

        dayButtons.forEach(btn => {
            const dayNum = parseInt(btn.getAttribute('data-day'));
            const lesson = scheduleData.find(l => l.day === dayNum);
            
            if (lesson && lesson.date) {
                const shortDate = lesson.date.substring(0, 5);
                btn.innerHTML = `${dayNames[dayNum]}<span class="date-label">${shortDate}</span>`;
                if (dayNum === 1) firstDate = lesson.date;
                if (dayNum === 6) lastDate = lesson.date;
            } else {
                btn.innerHTML = `${dayNames[dayNum]}<span class="date-label">--.--</span>`;
            }
        });

        if (firstDate && lastDate && weekIndicator) {
            weekIndicator.textContent = `Неделя: ${firstDate} - ${lastDate}`;
            weekIndicator.classList.remove('hidden');
        }
    }

    function renderRooms() {
        const container = document.getElementById('rooms-container');
        if (!container) return; // Защита от отсутствия контейнера

        container.innerHTML = '';

        if (isLoading || scheduleData.length === 0) {
            container.innerHTML = '<p style="color: #64748b;">Загрузка...</p>';
            return;
        }

        const blackList = ["22", "32", "39", "17"]; 
        let uniqueRooms = [...new Set(scheduleData.map(lesson => lesson.room))]
            .filter(room => room && /\d/.test(room) && !blackList.includes(String(room)))
            .sort((a, b) => parseInt(a) - parseInt(b));

        uniqueRooms.forEach(roomName => {
            const card = document.createElement('div');
            card.className = 'room-card';
            card.innerHTML = `<h3>Ауд. ${roomName}</h3><p>Все пары</p>`;
            
            card.addEventListener('click', () => {
                currentMode = 'room';
                selectedRoomName = String(roomName);
                if (scheduleTitle) scheduleTitle.textContent = `Аудитория ${roomName}`;
                if (btnBackSchedule) btnBackSchedule.innerHTML = `Назад к аудиториям`;
                hideAllViews();
                if (scheduleView) scheduleView.classList.remove('hidden'); 
                
                document.querySelectorAll('.day-btn').forEach(b => b.classList.remove('active'));
                const day1Btn = document.querySelector('.day-btn[data-day="1"]');
                if (day1Btn) day1Btn.classList.add('active');
                renderSchedule(1);
            });
            container.appendChild(card);
        });
    }

    const dayButtons = document.querySelectorAll('.day-btn');
    dayButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const button = e.target.closest('.day-btn');
            if (!button) return;
            dayButtons.forEach(b => b.classList.remove('active'));
            button.classList.add('active');
            renderSchedule(parseInt(button.getAttribute('data-day')));
        });
    });

    function renderSchedule(day) {
        const container = document.getElementById('schedule-container');
        if (!container) return;
        container.innerHTML = ''; 

        if (isLoading || scheduleData.length === 0) return;

        let lessons = [];

        if (currentMode === 'student' && currentUser) {
            lessons = scheduleData.filter(lesson => 
                lesson.day === day && lesson.group.includes(currentUser.group_name)
            );
        } else if (currentMode === 'room') {
            lessons = scheduleData.filter(lesson => 
                lesson.day === day && String(lesson.room) === String(selectedRoomName)
            );
        }

        if (lessons.length === 0) {
            container.innerHTML = '<p style="color: #64748b;">В этот день пар нет 🎉</p>';
            return;
        }

        lessons.sort((a, b) => a.time.localeCompare(b.time));

        lessons.forEach(lesson => {
            const card = document.createElement('div');
            card.className = 'schedule-card';
            
            const groupHtml = currentMode === 'room' ? `<span class="group-badge">${lesson.group}</span>` : '';

            card.innerHTML = `
                <div class="schedule-time">
                    <span>${lesson.time}</span>
                    <span class="date-badge">${lesson.date || ''}</span>
                    ${groupHtml}
                </div>
                <div class="schedule-info">
                    <h3>${lesson.subject}</h3>
                    <p>Ауд. ${lesson.room} · ${lesson.teacher}</p>
                </div>
            `;
            container.appendChild(card);
        });
    }
});