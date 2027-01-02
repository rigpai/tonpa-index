// Enhance the existing list in place. Never interpret a corpus or a query as HTML.
const tools = document.querySelector('search');
const input = tools.querySelector('input');
const order = tools.querySelector('select');
const entries = document.querySelector('.entries');
const count = document.querySelector('.columns [role="status"]');
const total = count.textContent;
const clear = tools.querySelector('button');

const rows = Array.from(entries.children, (row) => {
	const summary = row.querySelector('.what');
	const hint = document.createElement('div');
	hint.className = 'hint';
	summary.append(hint);
	const fields = Array.from(
		row.querySelectorAll('h2 a, .address, .what > p, [data-search]'),
		(field) => {
			const node = field.querySelector('a') ?? field;
			return {
				node,
				text: node.textContent,
				address: field.classList.contains('address'),
				label: field.dataset.search,
			};
		},
	);
	return { row, fields, hint, title: row.querySelector('h2').textContent };
});

function sort() {
	rows.sort((a, b) => {
		const left = a.row.dataset;
		const right = b.row.dataset;
		if (order.value === 'notes' && left.notes !== right.notes)
			return Number(right.notes) - Number(left.notes);
		if (order.value === 'recent' && left.updated !== right.updated)
			return right.updated.localeCompare(left.updated);
		return a.title.localeCompare(b.title, 'en');
	});
	for (const { row } of rows) entries.append(row);
}

// Keep the same line breaks as the static address, even inside a match.
// A word break adds no character to copied text or to the next search.
function addressParts(text) {
	return text
		.split('/')
		.flatMap((part, i) =>
			i ? ['/', document.createElement('wbr'), part] : [part],
		);
}

// Only fields with a current or previous match need new content.
function highlight({ node, text, address }, pattern) {
	const parts = pattern ? text.split(pattern) : [text];
	const matched = parts.length > 1;
	if (!matched && !node.querySelector('mark')) return false;
	node.replaceChildren(
		...parts.flatMap((part, i) => {
			const content = address ? addressParts(part) : [part];
			if (i % 2 === 0) return content;
			const mark = document.createElement('mark');
			mark.append(...content);
			return [mark];
		}),
	);
	return matched;
}

function filter() {
	const term = input.value.trim();
	const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const pattern = term && new RegExp(`(${literal})`, 'iu');
	let shown = 0;
	for (const { row, fields, hint } of rows) {
		hint.replaceChildren();
		let matched = !pattern;
		for (const field of fields) {
			if (!highlight(field, pattern)) continue;
			const { node, label } = field;
			// A hit only inside collapsed details should still explain the match.
			if (!matched && label)
				hint.append(
					label,
					' ',
					...Array.from(node.childNodes, (n) => n.cloneNode(true)),
				);
			matched = true;
		}
		row.hidden = !matched;
		if (matched) shown++;
	}
	count.textContent =
		shown === 0 ? 'No matches' : term ? `${shown} of ${total}` : total;
	clear.hidden = !input.value;
}

if (rows.length) {
	input.addEventListener('input', filter);
	order.addEventListener('change', sort);
	clear.addEventListener('click', () => {
		input.value = '';
		filter();
		input.focus();
	});
	// The static list already uses title order. A browser may restore another choice.
	if (order.value !== 'title') sort();
	filter();
	tools.hidden = false;
}
