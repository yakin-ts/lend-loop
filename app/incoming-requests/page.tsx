import { RequestsScreen } from "../requests-screen";

export const metadata = { title: "Incoming requests | LendLoop" };

export default function Page() {
  return <RequestsScreen role="lender" />;
}
