import { operationDetailId } from "./operation-detail-read";
import { operationParentToken, parseOperationToid } from "./operation-toid";

type OperationCursorRow = { id: string; paging_token?: unknown };

function position(value: unknown) {
  const id = operationDetailId(value), toid = id && parseOperationToid(id);
  return toid && operationParentToken(toid) !== null ? toid : null;
}

/** Either recorded identifier can prove an operation's application position. */
export function witnessedAccountOperationPosition(row: OperationCursorRow, invalid: () => Error) {
  const id = position(row.id), cursor = position(row.paging_token);
  if (id && cursor && id.id !== cursor.id) throw invalid();
  return id ?? cursor;
}

/** Checks each row of one descending page against its exclusive request cursor and witnessed positions. */
export function accountOperationOrder(cursor: string | null, invalid: () => Error) {
  const start = position(cursor);
  let before = start ? BigInt(start.id) : null;
  const ids = new Set<string>(), cursors = new Set<string>();
  return (row: OperationCursorRow, id: string) => {
    const token = row.paging_token ?? row.id;
    if (typeof token !== "string" || !token.trim() || ids.has(id) || cursors.has(token) ||
        token === cursor || row.id === cursor) throw invalid();
    const witnessed = witnessedAccountOperationPosition(row, invalid);
    if (witnessed) {
      const order = BigInt(witnessed.id);
      if (before !== null && order >= before) throw invalid();
      before = order;
    }
    ids.add(id);
    cursors.add(token);
    return { token, witnessed };
  };
}
