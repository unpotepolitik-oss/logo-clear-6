export default function Footer() {
  return (
    <footer className="border-t border-surfaceborder bg-white mt-16">
      <div className="max-w-7xl mx-auto px-6 lg:px-12 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 bg-anthracite rounded-sm flex items-center justify-center">
            <div className="h-2 w-2 bg-accentblue rounded-[2px]" />
          </div>
          <span className="font-display font-bold text-anthracite">
            Atelier Visuel
          </span>
          <span className="text-mutedink text-xs ml-3">
            Studio de production photo pour e-commerce
          </span>
        </div>
        <div className="flex items-center gap-6 text-xs text-mutedink">
          <span>&copy; {new Date().getFullYear()} Atelier Visuel</span>
          <a href="mailto:contact@atelier-visuel.com" className="hover:text-anthracite transition-colors">
            contact@atelier-visuel.com
          </a>
        </div>
      </div>
    </footer>
  );
}
