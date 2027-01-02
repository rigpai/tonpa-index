// Enhance the existing list in place. Never interpret a corpus or a query as HTML.
const tools = document.querySelector('search');
const input = tools.querySelector('input');
const order = tools.querySelector('select');
const entries = document.querySelector('.entries');
const count = document.querySelector('[role="status"]');
const empty = document.querySelector('.empty');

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

function filter() {
	const term = input.value.trim();
	const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const pattern = term && new RegExp(`(${literal})`, 'iu');
	let shown = 0;
	for (const { row, fields, hint } of rows) {
		hint.replaceChildren();
		let matched = !pattern;
		for (const { node, text, label } of fields) {
			const parts = pattern ? text.split(pattern) : [text];
			if (parts.length === 1) {
				if (node.childElementCount) node.textContent = text;
				continue;
			}
			node.replaceChildren(
				...parts.map((part, i) => {
					if (i % 2 === 0) return part;
					const mark = document.createElement('mark');
					mark.textContent = part;
					return mark;
				}),
			);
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
	count.textContent = `${term ? `${shown} of ${rows.length}` : shown} ${rows.length === 1 ? 'corpus' : 'corpora'}`;
	empty.hidden = shown !== 0;
}

if (rows.length) {
	input.addEventListener('input', filter);
	order.addEventListener('change', sort);
	empty.querySelector('button').addEventListener('click', () => {
		input.value = '';
		filter();
		input.focus();
	});
	// The static list already uses title order. A browser may restore another choice.
	if (order.value !== 'title') sort();
	filter();
	tools.hidden = false;
}
