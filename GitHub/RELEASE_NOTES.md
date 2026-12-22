# Spark-star EDA 1.1.0 · Windows x64

- 从 KiCad 符号和封装导入实体芯片，内置 ATmega328P-P、STM32F103C8Tx 和 XC7A35T-CSG324。导入范围为引脚和焊盘，圆角矩形会近似，制板前请核对。
- AVR 实验台支持 HEX、单步、按键、LED、电机使能及 ADC 联调。仅 ATmega328P 支持固件仿真，STM32 暂支持原理图及 PCB。
- FPGA 增加厂商引脚表、Bank 电平检查与引脚关联。
- PCB 增加增量同步、交叉定位、布线避障、多层覆铜、差分与等长调节。
- CAM 增加矢量网络提取、原理图网表比对、限层钻孔及故障高亮。

## 更新方式

请先保存工程并关闭程序。安装版可运行新版安装器更新原安装目录。便携版请解压到新目录后迁移 projects。不要用便携版覆盖安装版。GitHub 文件未签名，请核对 SHA256SUMS.txt。

## AVR 工具链

HEX 运行不需要编译器。C/C++ 编译依赖外置 Arduino AVR GCC 7.3.0，仅编译可信源码。
从 [Arduino 官方下载工具链](https://downloads.arduino.cc/tools/avr-gcc-7.3.0-atmel3.6.1-arduino7-i686-w64-mingw32.zip)，解压后将 avr 目录放到 %USERPROFILE%/Documents/Codex/SparkStarTools/ 并改名为 avr-7.3.0，确保其中有 bin/avr-gcc.exe 和 bin/avr-g++.exe。
工具链压缩文件 SHA-256 为 a54f64755fff4cb792a1495e5defdd789902a2a3503982e81b898299cf39800e。
