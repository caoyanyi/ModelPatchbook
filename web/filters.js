export function bindFilters(form, update) {
  form.oninput = update;
  form.onchange = update;
  form.onreset = (event) => {
    // Mobile browsers can flush microtasks before the native reset action.
    event.preventDefault();
    for (const field of form.querySelectorAll("input[name]")) {
      field.value = field.defaultValue;
    }
    update();
  };
}
