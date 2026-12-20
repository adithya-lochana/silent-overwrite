import { BadRequestException } from '@nestjs/common';
import { EditableField, editableFields, TicketChanges } from './ticket.entity';

export interface SaveBody {
  changes: TicketChanges;
  version?: number;
}

/** Reads a PUT body: editable fields as strings, and an optional integer version. */
export function parseSaveBody(body: unknown): SaveBody {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('the body must be a JSON object');
  }

  const changes: TicketChanges = {};
  let version: number | undefined;

  for (const [key, value] of Object.entries(body)) {
    if (key === 'version') {
      if (!Number.isInteger(value) || (value as number) < 1) {
        throw new BadRequestException('version must be a positive integer');
      }
      version = value as number;
    } else if ((editableFields as readonly string[]).includes(key)) {
      if (typeof value !== 'string') throw new BadRequestException(`${key} must be a string`);
      changes[key as EditableField] = value;
    } else {
      throw new BadRequestException(`unknown field "${key}"`);
    }
  }

  if (Object.keys(changes).length === 0) {
    throw new BadRequestException(`send at least one of: ${editableFields.join(', ')}`);
  }
  return { changes, version };
}
