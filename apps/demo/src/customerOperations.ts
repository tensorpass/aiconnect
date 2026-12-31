import type { ToolDefinition } from '@tensorpass/aiconnect';

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
}

export interface Complaint {
  id: string;
  customerId: string;
  issue: string;
  status: string;
}

export const CUSTOMERS: Customer[] = [
  {
    id: 'C001',
    name: 'Ada Johnson',
    email: 'ada@example.com',
    phone: '08030000001',
    status: 'Active',
  },
  {
    id: 'C002',
    name: 'David Okafor',
    email: 'david@example.com',
    phone: '08030000002',
    status: 'Active',
  },
  {
    id: 'C003',
    name: 'Grace Williams',
    email: 'grace@example.com',
    phone: '08030000003',
    status: 'Inactive',
  },
];

export const COMPLAINTS: Complaint[] = [
  {
    id: 'T001',
    customerId: 'C001',
    issue: 'Delayed delivery',
    status: 'Open',
  },
  {
    id: 'T002',
    customerId: 'C002',
    issue: 'Incorrect invoice',
    status: 'Resolved',
  },
];

export const SEARCH_CUSTOMER = 'search_customer';
export const LOG_COMPLAINT = 'log_complaint';
export const TRACK_COMPLAINT = 'track_complaint';
export const CUSTOMER_TOOLS: ToolDefinition[] = [
  {
    name: SEARCH_CUSTOMER,
    description: 'Search for a customer using their name, customer ID or email address.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Customer name, ID or email address.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: LOG_COMPLAINT,
    description: 'Record a new complaint for an existing customer.',
    inputSchema: {
      type: 'object',
      properties: {
        customerId: {
          type: 'string',
          description: 'The customer ID.',
        },
        issue: {
          type: 'string',
          description: 'Description of the complaint.',
        },
      },
      required: ['customerId', 'issue'],
    },
  },
  {
    name: TRACK_COMPLAINT,
    description: 'Check the status of an existing customer complaint.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        complaintId: {
          type: 'string',
          description: 'The complaint reference number.',
        },
      },
      required: ['complaintId'],
    },
  },
];
export function searchCustomer(query: string) {
  const searchTerm = query.toLowerCase().trim();

  const results = CUSTOMERS.filter((customer) =>
    customer.id.toLowerCase().includes(searchTerm) ||
    customer.name.toLowerCase().includes(searchTerm) ||
    customer.email.toLowerCase().includes(searchTerm),
  );

  return results;
}

export function logComplaint(customerId: string, issue: string) {
  const customer = CUSTOMERS.find(
    (item) => item.id.toLowerCase() === customerId.toLowerCase(),
  );

  if (!customer) {
    return { error: 'Customer not found. Please check the customer ID.' };
  }

  const complaint: Complaint = {
    id: `T${String(COMPLAINTS.length + 1).padStart(3, '0')}`,
    customerId: customer.id,
    issue,
    status: 'Open',
  };

  COMPLAINTS.push(complaint);

  return complaint;
}

export function trackComplaint(complaintId: string) {
  const complaint = COMPLAINTS.find(
    (item) => item.id.toLowerCase() === complaintId.toLowerCase(),
  );

  if (!complaint) {
    return { error: 'Complaint not found. Please check the reference number.' };
  }

  return complaint;
}