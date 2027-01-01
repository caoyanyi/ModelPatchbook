export function bindFilters(form, update) {
  // A second render on blur would detach the card before its click fires.
  form.oninput = update;
  form.onreset = (event) => {
    // Mobile browsers can flush microtasks before the native reset action.
    event.preventDefault();
    for (const field of form.querySelectorAll("input[name]")) {
      field.value = field.defaultValue;
    }
    update();
  };
}
