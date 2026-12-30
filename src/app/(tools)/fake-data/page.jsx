"use client";

import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
// with the route, so the header and the field show before the page loads
import "@/Components/field.css";

const Loading = () => {
	const { t } = useTranslation();
	return <main className="field"><p className="field-loading">{t("loading")}</p></main>;
};

// browser only: the structure is kept in sessionStorage
const FakeData = dynamic(() => import("@/Components/FakeData/FakeData"), {
	ssr: false,
	loading: Loading,
});

export default function Page() {
	return <FakeData />;
}
