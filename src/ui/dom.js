// Small DOM helpers shared by UI modules.

/** Append child elements or text strings to a parent node. */
function appendChildren(node, children) {
  for (const child of children) {
    if (child == null) continue;
    node.append(child instanceof Node ? child : String(child));
  }
}

/**
 * Create an element with optional CSS classes and children.
 * @param {string} tag HTML tag name, e.g. "div".
 * @param {string} [className] space-separated class names.
 * @param {...(Node|string)} children child elements or text.
 * @returns {HTMLElement} the created element.
 */
export function el(tag, className = "", ...children) {
  const node = document.createElement(tag);
  for (const cls of String(className).split(/\s+/)) {
    if (cls) node.classList.add(cls);
  }
  appendChildren(node, children);
  return node;
}

/** Remove all child nodes from an element. */
export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Replace the content of a container with new elements or text. */
export function render(root, ...children) {
  clear(root);
  appendChildren(root, children);
}
