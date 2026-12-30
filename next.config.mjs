/** @type {import('next').NextConfig} */
const nextConfig = {
	// self-contained server for the Docker image (see Dockerfile)
	output: "standalone",
	// keeps the metadata in <head> for every browser: Chrome ignores a manifest link placed in <body>,
	// and would not offer to install the app
	htmlLimitedBots: /.*/,
};

export default nextConfig;
