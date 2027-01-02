export function suggestedId(query) {
  const id = query.trim();
  if (
    id.length > 128 ||
    !/^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*(?::[a-z0-9][\w.-]*)?$/i.test(id) ||
    /(?:^|[/:._-])(?:sk|hf|gh[pousr]|github|bearer|api[_-]?key|token|secret|password|auth|error|http|https|failed|not[-_]?found|unauthorized|forbidden|[45]\d\d)(?:[/:._-]|$)/i.test(
      id,
    )
  )
    return "";
  return id;
}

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
