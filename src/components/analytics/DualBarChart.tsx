import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { formatINR } from "@/lib/calc";

interface DualBarData {
  name: string;
  taxableSales: number;
  gst: number;
}

interface DualBarChartProps {
  data: DualBarData[];
  title?: string;
  className?: string;
}

function formatAxisINR(value: number): string {
  if (value >= 100000) {
    const lakhs = value / 100000;
    return `₹${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
  }
  if (value >= 1000) {
    return `₹${(value / 1000).toFixed(0)}k`;
  }
  return `₹${Math.round(value)}`;
}

interface TooltipPayloadEntry {
  dataKey?: string;
  value?: number;
  color?: string;
}

function SalesVsGstTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const taxableSales = payload.find((p) => p.dataKey === "taxableSales")?.value ?? 0;
  const gst = payload.find((p) => p.dataKey === "gst")?.value ?? 0;
  const grandTotal = taxableSales + gst;

  return (
    <div
      className="bg-white rounded-lg p-3 text-xs space-y-1.5 border"
      style={{ boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)" }}
    >
      <p className="font-semibold text-gray-800">{label}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-gray-600">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#3b82f6]" />
          Taxable Sales
        </span>
        <span className="font-medium text-gray-900">{formatINR(taxableSales)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-gray-600">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#f59e0b]" />
          GST
        </span>
        <span className="font-medium text-gray-900">{formatINR(gst)}</span>
      </div>
      <div className="border-t pt-1.5 flex items-center justify-between gap-4 font-semibold text-gray-900">
        <span>Total</span>
        <span>{formatINR(grandTotal)}</span>
      </div>
    </div>
  );
}

export function DualBarChart({ data, title, className }: DualBarChartProps) {
  const shouldAngle = data.length > 8;
  const xInterval = data.length <= 12 ? 0 : "preserveStartEnd";

  return (
    <div className={`bg-white border rounded-xl p-6 shadow-sm ${className ?? ""}`}>
      {title && <h3 className="text-lg font-semibold mb-4">{title}</h3>}
      <div className="h-[300px] w-full">
        {data.length === 0 ? (
          <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
            No sales data for this period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 10, right: 10, left: 4, bottom: shouldAngle ? 20 : 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "#6b7280" }}
                interval={xInterval}
                angle={shouldAngle ? -35 : 0}
                textAnchor={shouldAngle ? "end" : "middle"}
                height={shouldAngle ? 48 : 30}
                dy={shouldAngle ? 4 : 8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                width={52}
                tick={{ fontSize: 12, fill: "#6b7280" }}
                tickFormatter={formatAxisINR}
              />
              <Tooltip content={<SalesVsGstTooltip />} cursor={{ fill: "rgba(59, 130, 246, 0.06)" }} />
              <Legend wrapperStyle={{ paddingTop: "10px", fontSize: "12px" }} />
              <Bar
                dataKey="taxableSales"
                stackId="total"
                fill="#3b82f6"
                radius={[0, 0, 0, 0]}
                name="Taxable Sales"
              />
              <Bar
                dataKey="gst"
                stackId="total"
                fill="#f59e0b"
                radius={[4, 4, 0, 0]}
                name="GST"
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
