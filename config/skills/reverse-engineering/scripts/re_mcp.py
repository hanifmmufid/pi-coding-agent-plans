#!/home/admin/.pi/agent/re-tools/mcp-venv/bin/python
"""On-demand MCP CLI bridge. No daemon or public listening port.
Usage: re_mcp.py chrome|jadx|ghidra [--target FILE] [--tool NAME --args JSON]
Tool calls require explicit --approved. Listing tools does not analyze a target.
"""
import argparse, asyncio, json, os
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
BASE='/home/admin/.pi/agent/re-tools'
async def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('server',choices=['chrome','jadx','ghidra'])
    p.add_argument('--target'); p.add_argument('--tool'); p.add_argument('--args',default='{}')
    p.add_argument('--approved',action='store_true')
    a=p.parse_args()
    if a.tool and not a.approved: p.error('Tool calls require --approved after reviewing target authorization and scope')
    if a.target and not a.approved: p.error('Loading a target requires --approved')
    if a.server=='chrome':
        cmd=BASE+'/node_modules/.bin/chrome-devtools-mcp'
        args=['--headless','--isolated','--no-usage-statistics','--executablePath=/home/admin/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell']
    elif a.server=='jadx':
        cmd=BASE+'/node_modules/.bin/jadx-mcp'; args=['--transport','STDIO']
        if a.target: args+=['--file',os.path.abspath(a.target)]
    else:
        if not a.target: p.error('Ghidra headless requires --target and --approved')
        cmd=BASE+'/mcp-venv/bin/ghidra-mcp'
        args=['--headless','--binary',os.path.abspath(a.target),'--discard','--ghidra-install-dir','/home/admin/.local/opt/ghidra','--extension-jar','/home/admin/.local/opt/ghidra/Ghidra/Extensions/GhidraMCP/lib/GhidraMCP.jar']
    async with stdio_client(StdioServerParameters(command=cmd,args=args,env=dict(os.environ))) as streams:
        async with ClientSession(*streams) as s:
            await s.initialize()
            result=await s.call_tool(a.tool,json.loads(a.args)) if a.tool else await s.list_tools()
            print(result.model_dump_json(indent=2))
asyncio.run(main())
