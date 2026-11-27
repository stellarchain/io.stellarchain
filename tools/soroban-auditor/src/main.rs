use soroban_auditor::app;
use structopt::StructOpt;

fn main() {
    let opt = app::Opt::from_args();
    if let Err(err) = app::run(opt) {
        eprintln!("{}", err);
        std::process::exit(1);
    }
}
