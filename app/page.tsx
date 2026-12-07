import { ListingsScreen } from "./listings";

export default function Home() {
  return <>
    <div className="mb-8 rounded-xl bg-emerald-950 px-6 py-9 text-stone-50 sm:px-10 sm:py-12">
      <h1 className="max-w-2xl font-serif text-4xl leading-tight sm:text-5xl">Tools to borrow from your neighbors.</h1>
      <p className="mt-3 text-emerald-100">Find a tool nearby or share one from your own toolbox.</p>
    </div>
    <ListingsScreen />
  </>;
}
