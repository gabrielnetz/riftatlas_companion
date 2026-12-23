// Evaluated in the RiftAtlas page by recorder.mjs as `(<this file>)(label)`, so it must stay a single
// function expression with no trailing semicolon. Returns:
// - summary.attributes: every data-* / aria-label attribute name with sample values
// - summary.testidTree: elements with data-testid, nested by ancestry, with their data-*, image alt texts and short text
// - html: the page body without <script> contents, for grepping anything the summary misses
(label) => {
  const MAX_SAMPLE_VALUES = 15;
  const MAX_TEXT = 80;
  const MAX_SAME_SIBLINGS = 3;

  const isCapturedAttribute = (name) => name.startsWith('data-') || name === 'aria-label';

  const attributeSamples = {};
  for (const element of document.body.querySelectorAll('*')) {
    for (const { name, value } of element.attributes) {
      if (!isCapturedAttribute(name)) continue;
      const samples = (attributeSamples[name] ??= new Set());
      if (samples.size < MAX_SAMPLE_VALUES) samples.add(value.slice(0, 120));
    }
  }

  const describeElement = (element) => {
    const { testid, ...data } = element.dataset;
    const ownImages = [...element.querySelectorAll(':scope > img, :scope > * > img')];
    return {
      testid,
      tag: element.tagName.toLowerCase(),
      data,
      ariaLabel: element.getAttribute('aria-label') ?? undefined,
      imageAlts: ownImages.map((image) => image.alt).filter(Boolean).slice(0, 10),
      text: element.textContent.trim().replace(/\s+/g, ' ').slice(0, MAX_TEXT) || undefined,
      children: [],
    };
  };

  const collectTestidNodes = (element, parentNode) => {
    let node = parentNode;
    if (element.dataset?.testid) {
      node = describeElement(element);
      parentNode.children.push(node);
    }
    for (const child of element.children) collectTestidNodes(child, node);
  };

  // Keep the first few of any run of same-testid siblings (e.g. 40 card slots) and count the rest.
  const collapseRepeats = (node) => {
    const keptByTestid = new Map();
    node.children = node.children.filter((child) => {
      const kept = keptByTestid.get(child.testid) ?? { count: 0 };
      kept.count += 1;
      keptByTestid.set(child.testid, kept);
      return kept.count <= MAX_SAME_SIBLINGS;
    });
    for (const [testid, { count }] of keptByTestid) {
      if (count > MAX_SAME_SIBLINGS) node.children.push({ testid, omittedSiblings: count - MAX_SAME_SIBLINGS });
    }
    node.children.forEach((child) => child.children && collapseRepeats(child));
  };

  const testidTree = { testid: 'ROOT', children: [] };
  collectTestidNodes(document.body, testidTree);
  collapseRepeats(testidTree);

  return {
    summary: {
      label,
      capturedAt: new Date().toISOString(),
      path: location.pathname,
      attributes: Object.fromEntries(Object.entries(attributeSamples).map(([name, values]) => [name, [...values]])),
      testidTree,
    },
    html: document.body.outerHTML.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>'),
  };
}
