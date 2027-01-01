import type { PurchasesStatus } from "@/api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@unicron/ui/select";

/** Which store a purchase is from, when its download didn't say. "": not picked. */
export function StoreSelect({ value, stores, onChange, label }: { value: string; stores: PurchasesStatus["stores"]; onChange: (v: string) => void; label: string }) {
  const items = [{ value: "", label: "Choose a store" }, ...stores.map((s) => ({ value: s.id, label: s.name })), { value: "other", label: "Another store" }];
  return (
    <Select value={value} onValueChange={(v) => onChange(typeof v === "string" ? v : "")} items={items}>
      <SelectTrigger size="sm" aria-label={label} className="max-w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((s) => (
          <SelectItem key={s.value} value={s.value}>
            {s.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
