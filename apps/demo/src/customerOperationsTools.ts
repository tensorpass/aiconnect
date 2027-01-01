import type { ToolSource } from '@tensorpass/aiconnect';
import { toolError } from '@tensorpass/aiconnect';
import {
  CUSTOMER_TOOLS,
  SEARCH_CUSTOMER,
  LOG_COMPLAINT,
  TRACK_COMPLAINT,
  searchCustomer,
  logComplaint,
  trackComplaint,
} from './customerOperations.ts';

export const customerOperationsTools: ToolSource = {
  listTools: async () => CUSTOMER_TOOLS,

  async callTool(name, args) {
    switch (name) {
      case SEARCH_CUSTOMER:
        return JSON.stringify(searchCustomer(String(args.query ?? '')));

      case LOG_COMPLAINT: {
        const result = logComplaint(
          String(args.customerId ?? ''),
          String(args.issue ?? ''),
        );

        return 'error' in result
          ? toolError(result.error)
          : JSON.stringify(result);
      }

      case TRACK_COMPLAINT: {
        const result = trackComplaint(String(args.complaintId ?? ''));

        return 'error' in result
          ? toolError(result.error)
          : JSON.stringify(result);
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  },
};