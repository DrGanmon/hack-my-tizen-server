window.onload = function () {
    function controls() {
        return Array.prototype.slice.call(document.querySelectorAll('button, input, [tabindex]'))
            .filter(function (element) { return !element.disabled; });
    }
    document.addEventListener('keydown', function (event) {
        var items = controls(), index = items.indexOf(document.activeElement);
        if (!items.length) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
            event.preventDefault();
            items[Math.min(items.length - 1, index + 1)].focus();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
            event.preventDefault();
            items[Math.max(0, index - 1)].focus();
        } else if (event.key === 'Enter') {
            event.preventDefault();
            var selected = items[index < 0 ? 0 : index];
            selected.focus();
            selected.click();
        }
    });
    // The service has no window. Connect even if Tizen refuses application.launch.
    deviceIP = '192.0.2.10';
    open();
};
