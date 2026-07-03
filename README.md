# Binance 工作日早报

一个轻量、只读的本地 Binance 市场早报页面，包含三个模块：

- 近一周新币与新交易对公告
- 24h 交易量前十
- 24h 涨幅前十

启动：

```powershell
.\start.ps1
```

打开：

```text
http://127.0.0.1:8765
```

页面只使用 Binance 官方公开数据，不执行交易，也不提供买卖建议。

## 数据来源

- 市场行情：Binance 公开市场数据接口 `data-api.binance.vision`
- 新币信息：Binance 公开公告页面；该页面接口并非正式开放 API，可能发生变化

## 声明

本项目为非官方社区项目，与 Binance 无隶属或合作关系。页面内容仅供信息展示，不构成投资建议。Binance 名称及相关商标归其权利人所有。

## License

[MIT](./LICENSE)
