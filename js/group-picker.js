function createGroupPicker(picker, { onSelect, acceptExactInput = false } = {}) {
    const search = picker.querySelector('[role="combobox"]');
    const popup = picker.querySelector('.group-picker-popup');
    const list = picker.querySelector('[role="listbox"]');
    const status = picker.querySelector('.group-picker-status');
    const normalize = value => value.trim().toLowerCase();
    let options = [];
    let matches = [];
    let activeIndex = -1;
    let value = '';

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

    function close() {
        popup.hidden = true;
        search.setAttribute('aria-expanded', 'false');
        setActive(-1);
    }

    function clear() {
        search.value = '';
        value = '';
        search.setCustomValidity('');
        close();
    }

    function show(query) {
        setActive(-1);
        matches = options.filter(option => option.searchText.includes(query));
        list.replaceChildren(...matches.map((group, index) => {
            const option = document.createElement('li');
            option.id = `${list.id}-option-${index}`;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', String(group.value === value));
            option.dataset.index = index;
            option.textContent = group.label;
            return option;
        }));
        popup.hidden = false;
        search.setAttribute('aria-expanded', 'true');
        status.hidden = matches.length > 0;
        status.textContent = matches.length ? '' : 'Группы не найдены';
        list.scrollTop = 0;
    }

    function open() {
        if (search.disabled || !popup.hidden) return;
        show(value ? '' : normalize(search.value));
        if (value) search.select();
    }

    function select(option) {
        search.value = option.label;
        value = option.value;
        search.setCustomValidity('');
        close();
        onSelect?.(value);
    }

    search.addEventListener('focus', open);
    search.addEventListener('click', open);
    search.addEventListener('input', () => {
        const query = normalize(search.value);
        value = acceptExactInput ? (options.find(option => option.searchText === query)?.value ?? '') : '';
        search.setCustomValidity(acceptExactInput && query && !value ? 'Выберите группу из списка' : '');
        show(query);
    });

    search.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape' && !popup.hidden) {
            event.preventDefault();
            close();
        } else if (event.key === 'Enter' && !popup.hidden && (activeIndex >= 0 || matches.length === 1)) {
            event.preventDefault();
            select(matches[Math.max(0, activeIndex)]);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            open();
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
        if (option) select(matches[option.dataset.index]);
    });
    picker.addEventListener('focusout', event => {
        if (event.relatedTarget && !picker.contains(event.relatedTarget)) close();
    });
    document.addEventListener('pointerdown', event => {
        if (!picker.contains(event.target)) close();
    });

    return {
        clear,
        setOptions(entries, emptyPlaceholder = 'Группы не найдены') {
            options = entries.map(option => ({ ...option, searchText: normalize(option.label) }));
            clear();
            search.placeholder = options.length ? 'Выберите группу' : emptyPlaceholder;
            search.disabled = !options.length;
        },
        get value() {
            return value;
        }
    };
}
