// Sample product data and the tools the assistant may call.
// In a real store this data comes from your catalog API or database;
// here it is a plain object so the example runs with no backend.

export const PRODUCT = {
  id: 'trail-runner-x2',
  name: 'Trail Runner X2',
  brand: 'NorthPeak',
  price: 129,
  currency: 'USD',
  description:
    'A lightweight trail running shoe with a waterproof membrane, grippy outsole and cushioned midsole for wet, rocky paths.',
  waterproof: true,
  weightGrams: 285,
  sizes: [
    { eu: 40, stock: 4 },
    { eu: 41, stock: 7 },
    { eu: 42, stock: 0 },
    { eu: 43, stock: 3 },
    { eu: 44, stock: 5 },
    { eu: 45, stock: 2 },
  ],
  colors: ['Forest Green', 'Charcoal', 'Sand'],
  shipping: 'Free shipping over $75. Delivery in 2-4 business days.',
  returns: 'Free returns within 60 days, even after a test run outdoors.',
  warranty: '2-year warranty against manufacturing defects.',
};

export function productSummary(product = PRODUCT) {
  return {
    name: product.name,
    brand: product.brand,
    price: `${product.price} ${product.currency}`,
    description: product.description,
    waterproof: product.waterproof,
    weightGrams: product.weightGrams,
    colors: product.colors,
    shipping: product.shipping,
    returns: product.returns,
    warranty: product.warranty,
  };
}

export function sizeAvailability(sizeEu, product = PRODUCT) {
  const size = product.sizes.find((entry) => entry.eu === Number(sizeEu));
  if (!size) {
    return { sizeEu: Number(sizeEu), available: false, note: 'This size is not offered.' };
  }
  return {
    sizeEu: size.eu,
    available: size.stock > 0,
    stock: size.stock,
    note: size.stock > 0 ? 'In stock.' : 'Out of stock right now.',
  };
}

// The tool source handed to <aiconnect-chat> through its `tools` property.
// listTools() describes the tools to the model; callTool() runs one call
// and returns a string the model reads.
export const productTools = {
  async listTools() {
    return [
      {
        name: 'get_product',
        description:
          'Get the details of the product on this page: price, description, waterproofing, weight, colors, shipping, returns and warranty.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'check_size',
        description: 'Check whether a shoe size (EU) is in stock for the product on this page.',
        inputSchema: {
          type: 'object',
          properties: {
            sizeEu: { type: 'number', description: 'The EU shoe size, for example 42' },
          },
          required: ['sizeEu'],
        },
      },
    ];
  },
  async callTool(name, args = {}) {
    if (name === 'get_product') {
      return JSON.stringify(productSummary());
    }
    if (name === 'check_size') {
      return JSON.stringify(sizeAvailability(args.sizeEu));
    }
    throw new Error(`Unknown tool ${name}`);
  },
};
