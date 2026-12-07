import { RequestsScreen } from "../requests-screen";

export const metadata = { title: "My requests | LendLoop" };

export default function Page() {
  return <RequestsScreen role="borrower" />;
}
