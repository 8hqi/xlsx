"use client";

import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
// with the route, so the header and the field show before the page loads
import "@/Components/field.css";

const Loading = () => {
	const { t } = useTranslation();
	return <main className="field"><p className="field-loading">{t("loading")}</p></main>;
};

// browser only: the workbook is kept in sessionStorage, and React Flow powers the graph views
const Converter = dynamic(() => import("@/Components/Converter/Converter"), {
	ssr: false,
	loading: Loading,
});

export default function Page() {
	return <Converter />;
}
