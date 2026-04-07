import RentflowWorkspace from "@/components/RentflowWorkspace";

export const metadata = {
  title: "RentFlow Pro | Quick Receipt",
};

export default function ReceiptPage() {
  return <RentflowWorkspace entryPoint="receipt" />;
}
